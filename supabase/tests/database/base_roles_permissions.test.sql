begin;

select plan(38);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000000001',
    'seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Seller User"}'
  ),
  (
    '00000000-0000-0000-0000-000000000002',
    'manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Manager User"}'
  ),
  (
    '00000000-0000-0000-0000-000000000003',
    'admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Admin User"}'
  ),
  (
    '00000000-0000-0000-0000-000000000004',
    'inactive-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Inactive Admin"}'
  ),
  (
    '00000000-0000-0000-0000-000000000005',
    'invalid-role@example.test',
    '{}',
    '{"full_name":"Invalid Role"}'
  );

select throws_ok(
  $$
    insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
    values (
      '00000000-0000-0000-0000-000000000007',
      'unknown-user-role@example.test',
      '{"role":"not-a-role"}',
      '{"full_name":"Unknown Role"}'
    )
  $$,
  '22023',
  'Unknown role key',
  'auth trigger rejects an unknown app metadata role'
);

select lives_ok(
  $$
    insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
    values (
      '00000000-0000-0000-0000-000000000008',
      'user-metadata-role@example.test',
      '{}',
      '{"role_key":"admin","full_name":"User Metadata Role"}'
    )
  $$,
  'auth trigger ignores a role key from user metadata'
);
select is(
  (
    select role_key
    from public.profiles
    where id = '00000000-0000-0000-0000-000000000008'
  ),
  'seller',
  'a user metadata role key cannot grant a privileged profile'
);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values (
  '00000000-0000-0000-0000-000000000006',
  'metadata-sync@example.test',
  '{}',
  '{"full_name":"Metadata Sync User"}'
);

update auth.users
set raw_app_meta_data = '{"role":"admin"}'
where id = '00000000-0000-0000-0000-000000000006';
select is(
  (select role_key from public.profiles where id = '00000000-0000-0000-0000-000000000006'),
  'admin',
  'valid app metadata role updates the profile'
);

update auth.users
set raw_app_meta_data = '{"role":"invalid-role"}'
where id = '00000000-0000-0000-0000-000000000006';
select is(
  (select role_key from public.profiles where id = '00000000-0000-0000-0000-000000000006'),
  'admin',
  'invalid app metadata role leaves the profile unchanged'
);

update public.profiles
set active = false
where id = '00000000-0000-0000-0000-000000000004';

set local role authenticated;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text,
  true
);

select results_eq(
  $$
    select key, public.has_permission(key)
    from public.permissions
    order by key
  $$,
  $$
    values
      ('ai.configure'::text, true),
      ('audit.view'::text, false),
      ('contacts.anonymize'::text, false),
      ('contacts.claim'::text, true),
      ('contacts.delete'::text, false),
      ('contacts.export'::text, false),
      ('contacts.import'::text, false),
      ('contacts.reassign'::text, false),
      ('contacts.view_all'::text, false),
      ('costs.manage'::text, false),
      ('dashboard.view_all'::text, false),
      ('inventory.edit'::text, true),
      ('messages.manage_all'::text, false),
      ('messages.view_deleted'::text, false),
      ('prices.edit'::text, false),
      ('sales.revert'::text, false),
      ('settings.edit'::text, false),
      ('stages.edit'::text, false),
      ('system.manage'::text, false),
      ('targets.edit'::text, false),
      ('templates.edit'::text, false),
      ('users.manage'::text, false),
      ('whatsapp.manage'::text, false)
  $$,
  'seller permission matrix'
);
select is(
  public.has_permission('costs.manage'),
  false,
  'seller cannot manage CRM costs'
);
select is(
  public.has_permission('contacts.anonymize'),
  false,
  'seller cannot anonymise contacts'
);
select is(
  public.has_permission('contacts.export'),
  false,
  'seller cannot export contacts'
);
select is(public.has_permission('contacts.view_all'), false, 'seller cannot view all contacts');

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text,
  true
);

select results_eq(
  $$
    select key, public.has_permission(key)
    from public.permissions
    order by key
  $$,
  $$
    values
      ('ai.configure'::text, false),
      ('audit.view'::text, false),
      ('contacts.anonymize'::text, false),
      ('contacts.claim'::text, false),
      ('contacts.delete'::text, false),
      ('contacts.export'::text, false),
      ('contacts.import'::text, false),
      ('contacts.reassign'::text, true),
      ('contacts.view_all'::text, true),
      ('costs.manage'::text, false),
      ('dashboard.view_all'::text, true),
      ('inventory.edit'::text, true),
      ('messages.manage_all'::text, true),
      ('messages.view_deleted'::text, true),
      ('prices.edit'::text, true),
      ('sales.revert'::text, false),
      ('settings.edit'::text, false),
      ('stages.edit'::text, false),
      ('system.manage'::text, false),
      ('targets.edit'::text, true),
      ('templates.edit'::text, true),
      ('users.manage'::text, false),
      ('whatsapp.manage'::text, false)
  $$,
  'manager permission matrix'
);
select is(
  public.has_permission('costs.manage'),
  false,
  'manager cannot manage CRM costs'
);
select is(
  public.has_permission('contacts.anonymize'),
  false,
  'manager cannot anonymise contacts'
);
select is(public.has_permission('prices.edit'), true, 'manager can edit prices');
select is(public.has_permission('settings.edit'), false, 'manager cannot edit settings');

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text,
  true
);

select results_eq(
  $$
    select key, public.has_permission(key)
    from public.permissions
    order by key
  $$,
  $$
    values
      ('ai.configure'::text, true),
      ('audit.view'::text, true),
      ('contacts.anonymize'::text, true),
      ('contacts.claim'::text, true),
      ('contacts.delete'::text, true),
      ('contacts.export'::text, true),
      ('contacts.import'::text, true),
      ('contacts.reassign'::text, true),
      ('contacts.view_all'::text, true),
      ('costs.manage'::text, true),
      ('dashboard.view_all'::text, true),
      ('inventory.edit'::text, true),
      ('messages.manage_all'::text, true),
      ('messages.view_deleted'::text, true),
      ('prices.edit'::text, true),
      ('sales.revert'::text, true),
      ('settings.edit'::text, true),
      ('stages.edit'::text, true),
      ('system.manage'::text, true),
      ('targets.edit'::text, true),
      ('templates.edit'::text, true),
      ('users.manage'::text, true),
      ('whatsapp.manage'::text, true)
  $$,
  'admin permission matrix'
);
select is(
  public.has_permission('costs.manage'),
  true,
  'admin can manage CRM costs'
);
select is(
  public.has_permission('contacts.anonymize'),
  true,
  'admin can anonymise contacts'
);
select is(public.has_permission('whatsapp.manage'), true, 'admin can manage WhatsApp');

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text,
  true
);

select is(public.has_permission('users.manage'), false, 'inactive admin has no permissions');
select is(public.current_role_key(), null::text, 'inactive profile has no current role');
select is((select count(*)::integer from public.profiles), 0, 'inactive admin cannot read profiles');
update public.profiles
set full_name = 'Changed Inactive Admin'
where id = '00000000-0000-0000-0000-000000000004';
reset role;
select is(
  (select full_name from public.profiles where id = '00000000-0000-0000-0000-000000000004'),
  'Inactive Admin',
  'inactive admin cannot update their own profile'
);
set local role authenticated;

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text,
  true
);

select is(
  (select role_key from public.profiles where id = '00000000-0000-0000-0000-000000000002'),
  'manager',
  'auth trigger assigns a valid role'
);
select is(
  (select full_name from public.profiles where id = '00000000-0000-0000-0000-000000000002'),
  'Manager User',
  'auth trigger copies full name'
);
select is(
  (select role_key from public.profiles where id = '00000000-0000-0000-0000-000000000005'),
  'seller',
  'auth trigger falls back when no role key was given'
);
select is(public.current_role_key(), 'manager', 'current role reflects the active profile');

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text,
  true
);

select lives_ok(
  $$
    update public.profiles
    set full_name = 'Updated Seller'
    where id = '00000000-0000-0000-0000-000000000001'
  $$,
  'seller can update their own name'
);
select is(
  (select full_name from public.profiles where id = '00000000-0000-0000-0000-000000000001'),
  'Updated Seller',
  'seller name update is saved'
);
select throws_ok(
  $$
    update public.profiles
    set role_key = 'admin'
    where id = '00000000-0000-0000-0000-000000000001'
  $$,
  '42501',
  'Only users with users.manage can change protected profile fields',
  'seller cannot change their own role'
);
select throws_ok(
  $$
    update public.profiles
    set created_at = '2020-01-01 00:00:00+00'::timestamptz
    where id = '00000000-0000-0000-0000-000000000001'
  $$,
  '42501',
  'Only users with users.manage can change protected profile fields',
  'seller cannot change their own creation timestamp'
);
update public.profiles
set full_name = 'Unauthorized'
where id = '00000000-0000-0000-0000-000000000002';
select is(
  (select full_name from public.profiles where id = '00000000-0000-0000-0000-000000000002'),
  'Manager User',
  'seller cannot update another profile'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text,
  true
);

select lives_ok(
  $$
    update public.profiles
    set role_key = 'manager'
    where id = '00000000-0000-0000-0000-000000000001'
  $$,
  'admin can change a profile role'
);
select is(
  (select role_key from public.profiles where id = '00000000-0000-0000-0000-000000000001'),
  'manager',
  'admin role change is saved'
);
select ok(
  exists (
    select 1
    from public.audit_log
    where table_name = 'profiles'
      and record_id = '00000000-0000-0000-0000-000000000001'
      and action = 'update'
      and actor_id = '00000000-0000-0000-0000-000000000003'
  ),
  'profile role change is audited with the admin actor'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text,
  true
);
select is((select count(*)::integer from public.audit_log), 0, 'seller cannot see audit rows');

select set_config(
  'request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000003', 'role', 'authenticated')::text,
  true
);
select ok((select count(*) > 0 from public.audit_log), 'admin can see audit rows');

set local role anon;
select throws_ok(
  $$select id from public.profiles$$,
  '42501',
  'permission denied for table profiles',
  'anon cannot select profiles'
);

reset role;
select * from finish();
rollback;
