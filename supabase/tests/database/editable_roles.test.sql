begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.roles (key, name_pt, is_system)
values
  ('editable_in_use', 'Perfil em uso', false),
  ('editable_no_manage', 'Sem gerenciamento', false);

insert into public.role_permissions (role_key, permission_key)
values ('editable_in_use', 'contacts.reassign');

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-4000-8000-000000098001',
    'editable-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Editable Seller"}'
  ),
  (
    '00000000-0000-4000-8000-000000098002',
    'editable-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Editable Admin"}'
  ),
  (
    '00000000-0000-4000-8000-000000098003',
    'editable-custom@example.test',
    '{"role":"editable_in_use"}',
    '{"full_name":"Editable Custom"}'
  ),
  (
    '00000000-0000-4000-8000-000000098004',
    'editable-no-manage@example.test',
    '{"role":"editable_no_manage"}',
    '{"full_name":"No Manage"}'
  ),
  (
    '00000000-0000-4000-8000-000000098005',
    'editable-inactive@example.test',
    '{"role":"seller"}',
    '{"full_name":"Inactive Editable User"}'
  );

update public.profiles
set active = false
where id = '00000000-0000-4000-8000-000000098005';

select is(
  (select count(*)::integer from public.permissions),
  23,
  'the permission catalogue includes all current keys'
);
select ok(
  not exists (
    select count(*)::integer
    from public.permissions
    where area not in (
      'contacts',
      'sales',
      'inventory',
      'ai',
      'settings',
      'dashboard',
      'system'
    )
      or label_pt is null
      or description_pt is null
  ),
  'every permission has valid Portuguese metadata'
);
select is(
  (
    select 1
    from public.role_permissions
    where role_key = 'admin'
  ),
  (select count(*)::integer from public.permissions),
  'admin has rows for every current permission'
);

insert into public.permissions (
  key,
  description,
  area,
  label_pt,
  description_pt,
  position
)
values (
  'test.future_permission',
  'Future permission',
  'system',
  'Permissão futura',
  'Permissão adicionada depois da definição dos perfis.',
  99
);

select is(
  public.role_has_permission('editable_in_use', 'contacts.reassign'),
  true,
  'role_has_permission reads a custom role permission'
);
select is(
  public.role_has_permission('editable_no_manage', 'contacts.reassign'),
  false,
  'role_has_permission denies a permission missing from a custom role'
);
select is(
  public.role_has_permission('admin', 'test.future_permission'),
  true,
  'admin role has every permission, including future keys'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000098001',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  public.has_permission('inventory.edit'),
  true,
  'seller can edit inventory by default'
);
select is(
  public.has_permission('ai.configure'),
  true,
  'seller can configure AI by default'
);
select is(
  public.has_permission('contacts.claim'),
  true,
  'seller can claim unassigned contacts by default'
);
select is(
  public.has_permission('prices.edit'),
  false,
  'seller cannot edit prices by default'
);
select ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.roles', 'INSERT')
    and not pg_catalog.has_table_privilege(
      'authenticated',
      'public.permissions',
      'UPDATE'
    )
    and not pg_catalog.has_table_privilege(
      'authenticated',
      'public.role_permissions',
      'DELETE'
    ),
  'authenticated users cannot write role and permission tables directly'
);
select throws_ok(
  $$select public.create_role('Perfil sem autorização')$$,
  '42501',
  'Permission denied to manage roles',
  'users without users.manage cannot create roles'
);
select throws_ok(
  $$select public.rename_role('editable_in_use', 'Renomeado')$$,
  '42501',
  'Permission denied to manage roles',
  'users without users.manage cannot rename roles'
);
select throws_ok(
  $$select public.delete_role('editable_in_use')$$,
  '42501',
  'Permission denied to manage roles',
  'users without users.manage cannot delete roles'
);
select throws_ok(
  $$select public.set_role_permission(
    'editable_no_manage',
    'contacts.reassign',
    true
  )$$,
  '42501',
  'Permission denied to manage roles',
  'users without users.manage cannot change role permissions'
);
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000098005',
    'role',
    'authenticated'
  )::text,
  true
);
select is(
  (select count(*)::integer from public.roles),
  0,
  'inactive profiles cannot read roles'
);
select is(
  (select count(*)::integer from public.permissions),
  0,
  'inactive profiles cannot read permissions'
);
select is(
  (select count(*)::integer from public.role_permissions),
  0,
  'inactive profiles cannot read role permissions'
);

reset role;
delete from public.role_permissions
where role_key = 'seller'
  and permission_key = 'ai.configure';

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000098001',
    'role',
    'authenticated'
  )::text,
  true
);
select is(
  public.has_permission('ai.configure'),
  false,
  'seller loses ai.configure after its permission row is removed'
);
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000098002',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  public.has_permission('test.future_permission'),
  true,
  'admin has permissions added after the role matrix was seeded'
);
select throws_ok(
  $$select public.rename_role('admin', 'Novo administrador')$$,
  '42501',
  'The admin role cannot be renamed',
  'admin cannot be renamed'
);
select throws_ok(
  $$select public.set_role_permission('admin', 'ai.configure', false)$$,
  '42501',
  'Admin permissions cannot be changed',
  'admin permissions cannot be changed'
);
select throws_ok(
  $$select public.delete_role('admin')$$,
  '42501',
  'System roles cannot be deleted',
  'admin system role cannot be deleted'
);
select throws_ok(
  $$select public.delete_role('manager')$$,
  '42501',
  'System roles cannot be deleted',
  'manager system role cannot be deleted'
);
select throws_ok(
  $$select public.delete_role('seller')$$,
  '42501',
  'System roles cannot be deleted',
  'seller system role cannot be deleted'
);

select set_config(
  'test.editable_roles.created_key',
  public.create_role('  Nova Equipe  '),
  true
);
select ok(
  current_setting('test.editable_roles.created_key')
    ~ '^perfil_[0-9a-f]{12}$',
  'create_role builds a key from a prefix and twelve UUID characters'
);
select is(
  (
    select name_pt
    from public.roles
    where key = current_setting('test.editable_roles.created_key')
  ),
  'Nova Equipe',
  'create_role trims the name'
);
select is(
  (
    select is_system
    from public.roles
    where key = current_setting('test.editable_roles.created_key')
  ),
  false,
  'create_role makes custom roles non-system'
);
select throws_ok(
  $$select public.create_role('nova equipe')$$,
  '23505',
  'duplicate_role_name',
  'role names are unique without regard to case'
);
select throws_ok(
  $$select public.create_role('   ')$$,
  '22023',
  'Role name must contain between 1 and 40 characters',
  'create_role rejects an empty name'
);
select throws_ok(
  $$select public.create_role(repeat('a', 41))$$,
  '22023',
  'Role name must contain between 1 and 40 characters',
  'create_role rejects names longer than forty characters'
);
select public.rename_role(
  current_setting('test.editable_roles.created_key'),
  'Equipe Renomeada'
);
select is(
  (
    select name_pt
    from public.roles
    where key = current_setting('test.editable_roles.created_key')
  ),
  'Equipe Renomeada',
  'custom roles can be renamed'
);
select throws_ok(
  format(
    'select public.rename_role(%L, %L)',
    current_setting('test.editable_roles.created_key'),
    'Perfil em uso'
  ),
  '23505',
  'duplicate_role_name',
  'renaming a role to an existing name is rejected'
);
select throws_ok(
  $$select public.delete_role('editable_in_use')$$,
  '23503',
  'role_in_use',
  'custom roles assigned to profiles cannot be deleted'
);

select set_config(
  'test.editable_roles.unused_key',
  public.create_role('Perfil temporário'),
  true
);
select lives_ok(
  $$select public.delete_role(current_setting('test.editable_roles.unused_key'))$$,
  'unused custom roles can be deleted'
);
select is(
  (
    select count(*)::integer
    from public.roles
    where key = current_setting('test.editable_roles.unused_key')
  ),
  0,
  'deleted unused roles are removed'
);
select lives_ok(
  $$select public.set_role_permission('seller', 'ai.configure', true)$$,
  'admin can enable a permission for another role'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000098001',
    'role',
    'authenticated'
  )::text,
  true
);
select is(
  public.has_permission('ai.configure'),
  true,
  'set_role_permission enables seller access'
);

select * from finish();
rollback;
