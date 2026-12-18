begin;

select plan(24);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000000101',
    'settings-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Settings Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000000102',
    'settings-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Settings Admin"}'
  ),
  (
    '00000000-0000-0000-0000-000000000103',
    'settings-inactive-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Settings Inactive Admin"}'
  );

update public.profiles
set active = false
where id = '00000000-0000-0000-0000-000000000103';

select is(
  (select count(*)::integer from public.store_settings),
  1,
  'one store settings row is seeded'
);
select is(
  (select count(*)::integer from public.opening_hours),
  7,
  'seven opening hours rows are seeded'
);
select is(
  (select closed from public.opening_hours where weekday = 0),
  true,
  'Sunday is seeded as closed'
);

set local role authenticated;

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000101',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (select count(*)::integer from public.store_settings),
  1,
  'seller can read store settings'
);
select is(
  (select count(*)::integer from public.opening_hours),
  7,
  'seller can read opening hours'
);
select is(
  (select count(*)::integer from public.holidays),
  0,
  'seller can read holidays'
);

update public.store_settings
set store_name = 'Unauthorized Store'
where id = 1;
select is(
  (select store_name from public.store_settings where id = 1),
  'Zenthor EV',
  'seller cannot update store settings'
);

update public.opening_hours
set opens_at = '08:00',
    closes_at = '18:00',
    closed = false
where weekday = 0;
select is(
  (select closed from public.opening_hours where weekday = 0),
  true,
  'seller cannot update opening hours'
);

select throws_ok(
  $$
    insert into public.holidays (date, label)
    values ('2030-01-01', 'Unauthorized')
  $$,
  '42501',
  'new row violates row-level security policy for table "holidays"',
  'seller cannot insert a holiday'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000102',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    update public.store_settings
    set store_name = 'Zenthor Centro',
        updated_by = '00000000-0000-0000-0000-000000000102'
    where id = 1
  $$,
  'admin can update store settings'
);
select is(
  (select store_name from public.store_settings where id = 1),
  'Zenthor Centro',
  'admin store settings update is saved'
);
select is(
  (select updated_by from public.store_settings where id = 1),
  '00000000-0000-0000-0000-000000000102'::uuid,
  'store settings update records its user'
);

select lives_ok(
  $$
    update public.opening_hours
    set opens_at = '08:30'
    where weekday = 1
  $$,
  'admin can update opening hours'
);
select is(
  (select opens_at from public.opening_hours where weekday = 1),
  '08:30'::time,
  'admin opening hours update is saved'
);

select lives_ok(
  $$
    insert into public.holidays (date, label)
    values ('2030-01-01', 'Ano Novo')
  $$,
  'admin can insert a holiday'
);
select is(
  (select count(*)::integer from public.holidays where date = '2030-01-01'),
  1,
  'admin holiday insert is saved'
);
select is(
  (select label from public.holidays where date = '2030-01-01'),
  'Ano Novo',
  'admin holiday label is saved'
);

select throws_ok(
  $$
    update public.opening_hours
    set opens_at = '08:00',
        closes_at = '08:00'
    where weekday = 1
  $$,
  '23514',
  'new row for relation "opening_hours" violates check constraint "opening_hours_hours_valid"',
  'opening hours reject equal opening and closing times'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000103',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (select count(*)::integer from public.store_settings),
  0,
  'inactive admin cannot read store settings'
);
select is(
  (select count(*)::integer from public.opening_hours),
  0,
  'inactive admin cannot read opening hours'
);
select is(
  (select count(*)::integer from public.holidays),
  0,
  'inactive admin cannot read holidays'
);

set local role anon;

select throws_ok(
  $$select * from public.store_settings$$,
  '42501',
  'permission denied for table store_settings',
  'anonymous users cannot read store settings'
);
select throws_ok(
  $$select * from public.opening_hours$$,
  '42501',
  'permission denied for table opening_hours',
  'anonymous users cannot read opening hours'
);
select throws_ok(
  $$select * from public.holidays$$,
  '42501',
  'permission denied for table holidays',
  'anonymous users cannot read holidays'
);

reset role;

select * from finish();
rollback;
