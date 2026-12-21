begin;

select plan(14);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000000201',
    'pipeline-alert-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Pipeline Alert Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000000203',
    'pipeline-alert-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Pipeline Alert Admin"}'
  );

select has_column(
  'public',
  'app_settings',
  'qualified_alert_minutes',
  'app settings has a qualified alert threshold'
);
select has_column(
  'public',
  'app_settings',
  'unanswered_alert_minutes',
  'app settings has an unanswered alert threshold'
);
select is(
  (select qualified_alert_minutes from public.app_settings where id = 1),
  30,
  'qualified alert threshold defaults to 30 minutes'
);
select is(
  (select unanswered_alert_minutes from public.app_settings where id = 1),
  30,
  'unanswered alert threshold defaults to 30 minutes'
);

select throws_ok(
  $$
    update public.app_settings
    set qualified_alert_minutes = 0
    where id = 1
  $$,
  '23514',
  'new row for relation "app_settings" violates check constraint "app_settings_qualified_alert_minutes_valid"',
  'qualified alert threshold rejects zero'
);
select throws_ok(
  $$
    update public.app_settings
    set qualified_alert_minutes = 10081
    where id = 1
  $$,
  '23514',
  'new row for relation "app_settings" violates check constraint "app_settings_qualified_alert_minutes_valid"',
  'qualified alert threshold rejects values above 10080'
);
select throws_ok(
  $$
    update public.app_settings
    set unanswered_alert_minutes = 0
    where id = 1
  $$,
  '23514',
  'new row for relation "app_settings" violates check constraint "app_settings_unanswered_alert_minutes_valid"',
  'unanswered alert threshold rejects zero'
);
select throws_ok(
  $$
    update public.app_settings
    set unanswered_alert_minutes = 10081
    where id = 1
  $$,
  '23514',
  'new row for relation "app_settings" violates check constraint "app_settings_unanswered_alert_minutes_valid"',
  'unanswered alert threshold rejects values above 10080'
);

set local role authenticated;

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000203',
    'role',
    'authenticated'
  )::text,
  true
);
select lives_ok(
  $$
    update public.app_settings
    set
      qualified_alert_minutes = 45,
      unanswered_alert_minutes = 60,
      updated_by = '00000000-0000-0000-0000-000000000203'
    where id = 1
  $$,
  'admin can update both alert thresholds'
);
select is(
  (select qualified_alert_minutes from public.app_settings where id = 1),
  45,
  'admin qualified threshold update is saved'
);
select is(
  (select unanswered_alert_minutes from public.app_settings where id = 1),
  60,
  'admin unanswered threshold update is saved'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000201',
    'role',
    'authenticated'
  )::text,
  true
);
with changed as (
  update public.app_settings
  set
    qualified_alert_minutes = 1,
    unanswered_alert_minutes = 1
  where id = 1
  returning id
)
select is(
  (select count(*)::integer from changed),
  0,
  'seller update affects zero rows'
);
select is(
  (select qualified_alert_minutes from public.app_settings where id = 1),
  45,
  'seller cannot change the qualified alert threshold'
);
select is(
  (select unanswered_alert_minutes from public.app_settings where id = 1),
  60,
  'seller cannot change the unanswered alert threshold'
);

reset role;
rollback;
