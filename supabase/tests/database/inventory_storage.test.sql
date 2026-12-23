begin;

select plan(6);

insert into public.roles (key, name_pt, is_system)
values ('inventory_storage_viewer', 'Leitura de estoque', false);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000000601',
    'inventory-storage-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Inventory Storage Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000000602',
    'inventory-storage-seller@example.test',
    '{"role":"inventory_storage_viewer"}',
    '{"full_name":"Inventory Storage Viewer"}'
  );

select ok(
  exists (
    select 1
    from storage.buckets
    where id = 'inventory'
  ),
  'inventory bucket exists'
);
select is(
  (select public from storage.buckets where id = 'inventory'),
  false,
  'inventory bucket is private'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000601',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    insert into storage.objects (bucket_id, name)
    values ('inventory', 'products/manager/sample.jpg')
  $$,
  'manager can insert inventory objects'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000602',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    insert into storage.objects (bucket_id, name)
    values ('inventory', 'products/seller/sample.jpg')
  $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'profile without inventory.edit cannot insert inventory objects'
);
select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'inventory'
  ),
  1,
  'profile without inventory.edit can select inventory objects'
);

set local role anon;
select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'inventory'
  ),
  0,
  'anonymous users cannot select inventory objects'
);

reset role;

select * from finish();
rollback;
