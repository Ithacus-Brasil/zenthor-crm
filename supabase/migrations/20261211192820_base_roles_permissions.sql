create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create table public.roles (
  key text primary key,
  name_pt text not null,
  is_system boolean default true
);

create table public.permissions (
  key text primary key,
  description text
);

create table public.role_permissions (
  role_key text not null references public.roles (key) on delete cascade,
  permission_key text not null references public.permissions (key) on delete cascade,
  primary key (role_key, permission_key)
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  role_key text not null default 'seller' references public.roles (key),
  active boolean not null default true,
  rr_enabled boolean not null default false,
  rr_order integer,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create trigger profiles_set_updated_at
before update on public.profiles
for each row
execute function public.set_updated_at();

create or replace function public.current_role_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select profile.role_key
  from public.profiles as profile
  where profile.id = auth.uid()
    and profile.active
$$;

create or replace function public.has_permission(p text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as profile
    join public.role_permissions as role_permission
      on role_permission.role_key = profile.role_key
    where profile.id = auth.uid()
      and profile.active
      and role_permission.permission_key = p
  )
$$;

revoke all on function public.current_role_key() from public, anon;
grant execute on function public.current_role_key() to authenticated;
revoke all on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text;
begin
  requested_role := new.raw_app_meta_data ->> 'role';

  if not exists (
    select 1
    from public.roles
    where key = requested_role
  ) then
    requested_role := 'seller';
  end if;

  insert into public.profiles (id, full_name, email, role_key)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    requested_role
  );

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_user();

create or replace function public.sync_profile_role_from_app_metadata()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text;
begin
  requested_role := new.raw_app_meta_data ->> 'role';

  if exists (
    select 1
    from public.roles
    where key = requested_role
  ) then
    update public.profiles
    set role_key = requested_role
    where id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function public.sync_profile_role_from_app_metadata()
from public, anon, authenticated;

create trigger on_auth_user_app_metadata_updated
after update of raw_app_meta_data on auth.users
for each row
when (
  (old.raw_app_meta_data ->> 'role')
  is distinct from
  (new.raw_app_meta_data ->> 'role')
)
execute function public.sync_profile_role_from_app_metadata();

create or replace function public.guard_profile_access_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and not public.has_permission('users.manage')
    and (
      new.role_key is distinct from old.role_key
      or new.active is distinct from old.active
      or new.rr_enabled is distinct from old.rr_enabled
      or new.rr_order is distinct from old.rr_order
      or new.email is distinct from old.email
      or new.id is distinct from old.id
      or new.created_at is distinct from old.created_at
    )
  then
    raise exception using
      errcode = '42501',
      message = 'Only users with users.manage can change protected profile fields';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_profile_access_fields() from public, anon, authenticated;

create trigger profiles_guard_access_fields
before update on public.profiles
for each row
execute function public.guard_profile_access_fields();

create table public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id text not null,
  action text not null,
  old jsonb,
  new jsonb,
  actor_id uuid default auth.uid(),
  created_at timestamptz default pg_catalog.now()
);

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb;
  new_row jsonb;
  record_row jsonb;
  row_id text;
begin
  if tg_op = 'INSERT' then
    new_row := pg_catalog.to_jsonb(new);
    record_row := new_row;
  elsif tg_op = 'UPDATE' then
    old_row := pg_catalog.to_jsonb(old);
    new_row := pg_catalog.to_jsonb(new);

    if old_row is not distinct from new_row then
      return new;
    end if;

    record_row := new_row;
  else
    old_row := pg_catalog.to_jsonb(old);
    record_row := old_row;
  end if;

  row_id := coalesce(
    record_row ->> 'id',
    (record_row ->> 'role_key') || ':' || (record_row ->> 'permission_key'),
    record_row::text
  );

  insert into public.audit_log (table_name, record_id, action, old, new)
  values (
    tg_table_name,
    row_id,
    pg_catalog.lower(tg_op),
    old_row,
    new_row
  );

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

revoke all on function public.audit_row_change() from public, anon, authenticated;

insert into public.roles (key, name_pt, is_system)
values
  ('seller', 'Vendedor', true),
  ('manager', 'Gerente', true),
  ('admin', 'Administrador', true);

insert into public.permissions (key, description)
values
  ('contacts.view_all', 'View all contacts'),
  ('contacts.reassign', 'Reassign contacts'),
  ('contacts.export', 'Export contacts'),
  ('inventory.edit', 'Edit inventory'),
  ('prices.edit', 'Edit product prices'),
  ('templates.edit', 'Edit message templates'),
  ('targets.edit', 'Edit sales targets'),
  ('dashboard.view_all', 'View all dashboard data'),
  ('users.manage', 'Manage users and roles'),
  ('settings.edit', 'Edit store settings'),
  ('stages.edit', 'Edit pipeline stages'),
  ('whatsapp.manage', 'Manage the WhatsApp connection'),
  ('ai.configure', 'Configure the AI agent'),
  ('audit.view', 'View the audit log');

insert into public.role_permissions (role_key, permission_key)
select 'seller', 'contacts.export'
union all
select 'manager', permission.key
from public.permissions as permission
where permission.key in (
  'contacts.export',
  'contacts.view_all',
  'contacts.reassign',
  'inventory.edit',
  'prices.edit',
  'templates.edit',
  'targets.edit',
  'dashboard.view_all'
)
union all
select 'admin', permission.key
from public.permissions as permission;

create trigger profiles_audit_row_change
after insert or update or delete on public.profiles
for each row
execute function public.audit_row_change();

create trigger role_permissions_audit_row_change
after insert or update or delete on public.role_permissions
for each row
execute function public.audit_row_change();

alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.profiles enable row level security;
alter table public.audit_log enable row level security;

revoke all on table
  public.roles,
  public.permissions,
  public.role_permissions,
  public.profiles,
  public.audit_log
from public, anon, authenticated;

grant select on table public.roles, public.permissions, public.role_permissions to authenticated;
grant select, update on table public.profiles to authenticated;
grant select on table public.audit_log to authenticated;

create policy roles_select_authenticated
on public.roles
for select
to authenticated
using (true);

create policy permissions_select_authenticated
on public.permissions
for select
to authenticated
using (true);

create policy role_permissions_select_authenticated
on public.role_permissions
for select
to authenticated
using (true);

create policy profiles_select_authenticated
on public.profiles
for select
to authenticated
using (public.current_role_key() is not null);

create policy profiles_update_authenticated
on public.profiles
for update
to authenticated
using (
  (id = auth.uid() and public.current_role_key() is not null)
  or public.has_permission('users.manage')
)
with check (
  (id = auth.uid() and public.current_role_key() is not null)
  or public.has_permission('users.manage')
);

create policy audit_log_select_authorized
on public.audit_log
for select
to authenticated
using (public.has_permission('audit.view'));