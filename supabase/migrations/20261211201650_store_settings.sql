create table public.store_settings (
  id smallint primary key default 1 check (id = 1),
  store_name text not null,
  legal_name text,
  address text,
  map_link text,
  phone text,
  timezone text not null default 'America/Sao_Paulo',
  updated_at timestamptz not null default pg_catalog.now(),
  updated_by uuid references public.profiles (id)
);

create table public.opening_hours (
  weekday smallint primary key check (weekday between 0 and 6),
  opens_at time,
  closes_at time,
  closed boolean not null default false,
  updated_at timestamptz not null default pg_catalog.now(),
  constraint opening_hours_hours_valid check (
    closed
    or (
      opens_at is not null
      and closes_at is not null
      and opens_at < closes_at
    )
  )
);

create table public.holidays (
  id uuid primary key default gen_random_uuid(),
  date date not null unique,
  label text not null,
  created_at timestamptz not null default pg_catalog.now()
);

insert into public.store_settings (id, store_name)
values (1, 'Zenthor EV')
on conflict (id) do nothing;

insert into public.opening_hours (weekday, opens_at, closes_at, closed)
values
  (0, null, null, true),
  (1, '08:00', '18:00', false),
  (2, '08:00', '18:00', false),
  (3, '08:00', '18:00', false),
  (4, '08:00', '18:00', false),
  (5, '08:00', '18:00', false),
  (6, '08:00', '12:00', false)
on conflict (weekday) do nothing;

create trigger store_settings_set_updated_at
before update on public.store_settings
for each row
execute function public.set_updated_at();

create trigger opening_hours_set_updated_at
before update on public.opening_hours
for each row
execute function public.set_updated_at();

create trigger store_settings_audit
after insert or update or delete on public.store_settings
for each row
execute function public.audit_row_change();

create trigger opening_hours_audit
after insert or update or delete on public.opening_hours
for each row
execute function public.audit_row_change();

create trigger holidays_audit
after insert or update or delete on public.holidays
for each row
execute function public.audit_row_change();

alter table public.store_settings enable row level security;
alter table public.opening_hours enable row level security;
alter table public.holidays enable row level security;

revoke all on public.store_settings, public.opening_hours, public.holidays
from public, anon, authenticated;

grant select, update on public.store_settings to authenticated;
grant select, insert, update, delete on public.opening_hours to authenticated;
grant select, insert, update, delete on public.holidays to authenticated;

create policy store_settings_select_authenticated
on public.store_settings
for select
to authenticated
using (public.current_role_key() is not null);

create policy store_settings_update_authorized
on public.store_settings
for update
to authenticated
using (public.has_permission('settings.edit'))
with check (public.has_permission('settings.edit'));

create policy opening_hours_select_authenticated
on public.opening_hours
for select
to authenticated
using (public.current_role_key() is not null);

create policy opening_hours_insert_authorized
on public.opening_hours
for insert
to authenticated
with check (public.has_permission('settings.edit'));

create policy opening_hours_update_authorized
on public.opening_hours
for update
to authenticated
using (public.has_permission('settings.edit'))
with check (public.has_permission('settings.edit'));

create policy opening_hours_delete_authorized
on public.opening_hours
for delete
to authenticated
using (public.has_permission('settings.edit'));

create policy holidays_select_authenticated
on public.holidays
for select
to authenticated
using (public.current_role_key() is not null);

create policy holidays_insert_authorized
on public.holidays
for insert
to authenticated
with check (public.has_permission('settings.edit'));

create policy holidays_update_authorized
on public.holidays
for update
to authenticated
using (public.has_permission('settings.edit'))
with check (public.has_permission('settings.edit'));

create policy holidays_delete_authorized
on public.holidays
for delete
to authenticated
using (public.has_permission('settings.edit'));
