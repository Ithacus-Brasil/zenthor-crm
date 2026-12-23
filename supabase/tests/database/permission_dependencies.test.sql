begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.roles (key, name_pt, is_system)
values ('permission_dependencies_test', 'Dependências de permissões', false);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values (
  '00000000-0000-4000-8000-000000015501',
  'permission-dependencies-admin@example.test',
  '{"role":"admin"}',
  '{"full_name":"Permission Dependencies Admin"}'
);

select is(
  (select requires from public.permissions where key = 'prices.edit'),
  array['inventory.edit']::text[],
  'prices.edit declares its inventory dependency'
);
select is(
  (select requires from public.permissions where key = 'contacts.reassign'),
  array['contacts.view_all']::text[],
  'contacts.reassign declares its view-all dependency'
);
select is(
  (select requires from public.permissions where key = 'dashboard.view_all'),
  array['contacts.view_all']::text[],
  'dashboard.view_all declares its contacts dependency'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.role_permissions as grant_row
    join public.permissions as permission
      on permission.key = grant_row.permission_key
    cross join lateral pg_catalog.unnest(permission.requires)
      as dependency(permission_key)
    where not exists (
      select 1
      from public.role_permissions as dependency_grant
      where dependency_grant.role_key = grant_row.role_key
        and dependency_grant.permission_key = dependency.permission_key
    )
  ),
  0,
  'existing grants include every required permission'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000015501","role":"authenticated"}',
  true
);
set local role authenticated;

select public.set_role_permission(
  'permission_dependencies_test',
  'prices.edit',
  true
);
select ok(
  exists (
    select 1
    from public.role_permissions
    where role_key = 'permission_dependencies_test'
      and permission_key = 'prices.edit'
  )
  and exists (
    select 1
    from public.role_permissions
    where role_key = 'permission_dependencies_test'
      and permission_key = 'inventory.edit'
  ),
  'enabling prices.edit also enables inventory.edit'
);

select public.set_role_permission(
  'permission_dependencies_test',
  'contacts.reassign',
  true
);
select public.set_role_permission(
  'permission_dependencies_test',
  'dashboard.view_all',
  true
);
select public.set_role_permission(
  'permission_dependencies_test',
  'contacts.view_all',
  false
);
select ok(
  not exists (
    select 1
    from public.role_permissions
    where role_key = 'permission_dependencies_test'
      and permission_key in (
        'contacts.view_all',
        'contacts.reassign',
        'dashboard.view_all'
      )
  ),
  'disabling contacts.view_all also disables dependent permissions'
);

reset role;
select * from finish();
rollback;
