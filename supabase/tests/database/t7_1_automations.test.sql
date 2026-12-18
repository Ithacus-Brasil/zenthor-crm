begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000007001',
    't7-automations-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"T7 Automations Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000007002',
    't7-automations-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T7 Automations Manager"}'
  );

insert into public.contacts (
  id,
  name,
  phone_e164,
  assignee_kind,
  assignee_user_id
)
values
  (
    '00000000-0000-0000-0000-000000007011',
    'M5 Replan Contact',
    '+5511987657001',
    'user',
    '00000000-0000-0000-0000-000000007001'
  ),
  (
    '00000000-0000-0000-0000-000000007012',
    'M6 Replan Contact',
    '+5511987657002',
    'user',
    '00000000-0000-0000-0000-000000007001'
  );

insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at,
  duration_min,
  status,
  created_by_kind,
  created_at
)
values
  (
    '00000000-0000-0000-0000-000000007021',
    '00000000-0000-0000-0000-000000007011',
    '00000000-0000-0000-0000-000000007001',
    (
      (
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
        + 3
      )::timestamp
      + time '15:00'
    ) at time zone 'America/Sao_Paulo',
    60,
    'scheduled',
    'user',
    pg_catalog.now()
  ),
  (
    '00000000-0000-0000-0000-000000007022',
    '00000000-0000-0000-0000-000000007012',
    '00000000-0000-0000-0000-000000007001',
    pg_catalog.now() + interval '90 minutes',
    60,
    'scheduled',
    'user',
    pg_catalog.now()
  );

insert into public.scheduled_messages (
  id,
  contact_id,
  visit_id,
  code,
  scheduled_for
)
values
  (
    '00000000-0000-0000-0000-000000007031',
    '00000000-0000-0000-0000-000000007011',
    '00000000-0000-0000-0000-000000007021',
    'M5',
    (
      (
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
        + 3
      )::timestamp
      + time '08:00'
    ) at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000007032',
    '00000000-0000-0000-0000-000000007012',
    '00000000-0000-0000-0000-000000007022',
    'M6',
    pg_catalog.now() + interval '60 minutes'
  );

set local role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000007001","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M5',
      true,
      'Bom dia, {name}',
      '{"at":"09:00"}'
    )
  $$,
  '42501',
  'Permission denied to edit automation messages',
  'seller cannot update automation settings'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000007002","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M5',
      true,
      '',
      '{"at":"09:00"}'
    )
  $$,
  '22023',
  'Invalid automation template',
  'empty automation templates are rejected'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M5',
      true,
      pg_catalog.repeat('x', 1001),
      '{"at":"09:00"}'
    )
  $$,
  '22023',
  'Invalid automation template',
  'automation templates longer than 1000 characters are rejected'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M5',
      true,
      'Bom dia, {custom}',
      '{"at":"09:00"}'
    )
  $$,
  '22023',
  'Unknown automation template variable',
  'unknown template variables are rejected'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M5',
      true,
      'Bom dia, {name}',
      '{"at":"06:15"}'
    )
  $$,
  '22023',
  'Invalid M5 timing',
  'M5 accepts only half-hour times between 06:00 and 12:00'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M6',
      false,
      'Oi, {name}',
      '{"minutes_before":20}'
    )
  $$,
  '22023',
  'Invalid M6 timing',
  'M6 accepts only the supported lead times'
);

select throws_ok(
  $$
    select public.update_automation_message(
      null::public.automation_code,
      true,
      'Mensagem',
      '{}'
    )
  $$,
  '22023',
  'Unsupported automation code',
  'automation settings RPC rejects a null automation code'
);

select lives_ok(
  $$
    select public.update_automation_message(
      'M5',
      true,
      'Bom dia, {name}! Sua visita é às {time} na {store_name}.',
      '{"at":"09:00"}'
    )
  $$,
  'manager can update M5 and re-plan future scheduled rows'
);

select is(
  (
    select scheduled_for
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000007031'
  ),
  (
    (
      (
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
        + 3
      )::timestamp
      + time '09:00'
    ) at time zone 'America/Sao_Paulo'
  ),
  'M5 timing change re-plans a future scheduled row'
);

select lives_ok(
  $$
    select public.update_automation_message(
      'M6',
      false,
      'Oi, {name}! Lembrete às {time}.',
      '{"minutes_before":45}'
    )
  $$,
  'manager can change M6 timing'
);

select is(
  (
    select status::text
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000007032'
  ),
  'cancelled',
  'M6 timing change cancels a visit booked less than two hours ahead'
);

select is(
  (
    select skip_reason
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000007032'
  ),
  'replanned',
  'cancelled M6 row records the replanned reason'
);

select throws_ok(
  $$
    update public.automation_messages
    set template = 'Direct update'
    where code = 'M5'
  $$,
  '42501',
  'permission denied for table automation_messages',
  'authenticated users cannot update automation messages directly'
);

select * from finish();
rollback;
