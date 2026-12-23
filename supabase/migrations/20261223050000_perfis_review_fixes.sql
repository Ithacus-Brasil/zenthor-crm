alter table public.permissions
  add column requires text[] not null default '{}'::text[];

update public.permissions
set requires = array['inventory.edit']::text[]
where key = 'prices.edit';

update public.permissions
set requires = array['contacts.view_all']::text[]
where key in ('contacts.reassign', 'dashboard.view_all');

insert into public.role_permissions (role_key, permission_key)
select distinct grant_row.role_key, dependency.permission_key
from public.role_permissions as grant_row
join public.permissions as permission
  on permission.key = grant_row.permission_key
cross join lateral pg_catalog.unnest(permission.requires)
  as dependency(permission_key)
on conflict (role_key, permission_key) do nothing;

create or replace function public.set_role_permission(
  p_role text,
  p_permission text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('users.manage') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to manage roles';
  end if;

  if p_role = 'admin' then
    raise exception using
      errcode = '42501',
      message = 'Admin permissions cannot be changed';
  end if;

  if p_enabled is null then
    raise exception using
      errcode = '22023',
      message = 'Permission state is required';
  end if;

  if p_enabled then
    insert into public.role_permissions (role_key, permission_key)
    values (p_role, p_permission)
    on conflict (role_key, permission_key) do nothing;

    insert into public.role_permissions (role_key, permission_key)
    select p_role, dependency.permission_key
    from public.permissions as permission
    cross join lateral pg_catalog.unnest(permission.requires)
      as dependency(permission_key)
    where permission.key = p_permission
    on conflict (role_key, permission_key) do nothing;
  else
    delete from public.role_permissions as grant_row
    where grant_row.role_key = p_role
      and (
        grant_row.permission_key = p_permission
        or exists (
          select 1
          from public.permissions as dependent
          where dependent.key = grant_row.permission_key
            and p_permission = any(dependent.requires)
        )
      );
  end if;
end;
$$;
