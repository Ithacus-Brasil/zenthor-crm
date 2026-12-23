begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.roles (key, name_pt, is_system)
values ('t6_visit_claimless', 'Agendamento sem claim', false);
insert into public.role_permissions (role_key, permission_key)
values ('t6_visit_claimless', 'contacts.view_all');

select set_config(
  'test.t6_1.today',
  (pg_catalog.now() at time zone 'America/Sao_Paulo')::date::text,
  true
);
select set_config(
  'test.t6_1.weekday',
  (
    select min(candidate.day)::text
    from pg_catalog.generate_series(3, 14) as series(day_offset)
    cross join lateral (
      select
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
        + series.day_offset as day
    ) as candidate
    where extract(dow from candidate.day::timestamp)::integer between 1 and 5
  ),
  true
);
select set_config(
  'test.t6_1.saturday',
  (
    select min(candidate.day)::text
    from pg_catalog.generate_series(3, 14) as series(day_offset)
    cross join lateral (
      select
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
        + series.day_offset as day
    ) as candidate
    where extract(dow from candidate.day::timestamp)::integer = 6
  ),
  true
);
select set_config(
  'test.t6_1.sunday',
  (
    select min(candidate.day)::text
    from pg_catalog.generate_series(3, 14) as series(day_offset)
    cross join lateral (
      select
        (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
        + series.day_offset as day
    ) as candidate
    where extract(dow from candidate.day::timestamp)::integer = 0
  ),
  true
);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000006001',
    't6-visits-seller-a@example.test',
    '{"role":"seller"}',
    '{"full_name":"T6 Visits Seller A"}'
  ),
  (
    '00000000-0000-0000-0000-000000006002',
    't6-visits-seller-b@example.test',
    '{"role":"seller"}',
    '{"full_name":"T6 Visits Seller B"}'
  ),
  (
    '00000000-0000-0000-0000-000000006003',
    't6-visits-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T6 Visits Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000006004',
    't6-visits-claimless@example.test',
    '{"role":"t6_visit_claimless"}',
    '{"full_name":"T6 Visits Claimless"}'
  );

insert into public.products (id, brand, model, price, active)
values
  (
    '00000000-0000-0000-0000-000000006010',
    'Zenthor',
    'T6 Visit Active',
    1000,
    true
  ),
  (
    '00000000-0000-0000-0000-000000006011',
    'Zenthor',
    'T6 Visit Inactive',
    1000,
    false
  );

insert into public.product_variants (id, product_id, color, quantity)
values (
  '00000000-0000-0000-0000-000000006012',
  '00000000-0000-0000-0000-000000006010',
  'T6 Visit Black',
  2
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id
)
values
  (
    '00000000-0000-0000-0000-000000006101',
    'Default Reminder Contact',
    '+5511987654301',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006102',
    'Explicit Reminder Contact',
    '+5511987654302',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006103',
    'Self Claim Contact',
    '+5511987654303',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'none',
    null
  ),
  (
    '00000000-0000-0000-0000-000000006104',
    'Other Seller Contact',
    '+5511987654304',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006105',
    'Invisible Contact',
    '+5511987654305',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006002'
  ),
  (
    '00000000-0000-0000-0000-000000006106',
    'Won Contact',
    '+5511987654306',
    (select id from public.pipeline_stages where system_kind = 'won'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006107',
    'Reschedule Contact',
    '+5511987654307',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006108',
    'Cancel Contact',
    '+5511987654308',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006109',
    null,
    '+5511987654321',
    (select id from public.pipeline_stages where system_kind = 'visit_scheduled'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006110',
    'Attended Contact',
    '+5511987654310',
    (select id from public.pipeline_stages where system_kind = 'visit_scheduled'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006111',
    'Future Attended Contact',
    '+5511987654311',
    (select id from public.pipeline_stages where system_kind = 'visit_scheduled'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006112',
    'Future No Show Contact',
    '+5511987654312',
    (select id from public.pipeline_stages where system_kind = 'visit_scheduled'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006113',
    'Inactive Product Contact',
    '+5511987654313',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006114',
    'Manager Assigned Contact',
    '+5511987654314',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'none',
    null
  ),
  (
    '00000000-0000-0000-0000-000000006115',
    'Won Visit Contact',
    '+5511987654315',
    (select id from public.pipeline_stages where system_kind = 'visit_scheduled'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006116',
    'Lost Visit Contact',
    '+5511987654316',
    (select id from public.pipeline_stages where system_kind = 'visit_scheduled'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006117',
    'Future Today No-Show Contact',
    '+5511987654317',
    (select id from public.pipeline_stages where system_kind = 'visit_scheduled'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006118',
    'Visit Confirmation Contact',
    '+5511987654318',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006001'
  ),
  (
    '00000000-0000-0000-0000-000000006119',
    'Invisible Confirmation Contact',
    '+5511987654319',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006002'
  ),
  (
    '00000000-0000-0000-0000-000000006120',
    'Claimless Visit Contact',
    '+5511987654320',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'none',
    null
  ),
  (
    '00000000-0000-0000-0000-000000006121',
    'Claimless AI Visit Contact',
    '+5511987654399',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'ai',
    null
  );

insert into public.holidays (date, label)
values (
  current_setting('test.t6_1.weekday')::date + 7,
  'T6.1 test holiday'
)
on conflict (date) do update
set label = excluded.label;

update public.automation_messages
set enabled = true
where code = 'M5'::public.automation_code;

insert into public.scheduled_messages (id, contact_id, code, scheduled_for)
values (
  '00000000-0000-0000-0000-000000006190',
  '00000000-0000-0000-0000-000000006101',
  'M6',
  pg_catalog.now()
);

update public.scheduled_messages
set status = 'cancelled'::public.scheduled_message_status,
    skip_reason = 'm6_removed'
where code = 'M6'::public.automation_code
  and status = 'scheduled'::public.scheduled_message_status;

select is(
  (
    select status::text
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000006190'
  ),
  'cancelled',
  'M6 removal cancels pending reminder rows'
);

select is(
  (
    select skip_reason
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000006190'
  ),
  'm6_removed',
  'M6 removal records its skip reason'
);

select is(
  (
    select count(*)::integer
    from public.plan_visit_confirmations(
      (
        (
          current_setting('test.t6_1.today')::date::timestamp
          + time '15:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      (
        (
          current_setting('test.t6_1.today')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      false
    )
  ),
  0,
  'planner skips M5 for a same-day visit'
);

select is(
  (
    select scheduled_for
    from public.plan_visit_confirmations(
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      (
        (
          (current_setting('test.t6_1.weekday')::date - 1)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      false
    )
    where code = 'M5'::public.automation_code
  ),
  (
    (
      current_setting('test.t6_1.weekday')::date::timestamp
      + time '08:00'
    ) at time zone 'America/Sao_Paulo'
  ),
  'planner schedules M5 at 08:00 local for a next-day visit'
);

select is(
  (
    select count(*)::integer
    from public.plan_visit_confirmations(
      (
        (
          current_setting('test.t6_1.today')::date::timestamp
          + time '15:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      (
        (
          current_setting('test.t6_1.today')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      true
    )
    where code = 'M6'::public.automation_code
  ),
  0,
  'planner ignores the deprecated M6 parameter'
);

update public.automation_messages
set enabled = false
where code = 'M5'::public.automation_code;

select is(
  (
    select count(*)::integer
    from public.plan_visit_confirmations(
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      (
        (
          (current_setting('test.t6_1.weekday')::date - 1)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      false
    )
  ),
  0,
  'planner skips M5 when it is disabled'
);

update public.automation_messages
set enabled = true
where code = 'M5'::public.automation_code;

insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at,
  status,
  created_by_kind,
  created_by,
  send_reminder_m6
)
values
  (
    '00000000-0000-0000-0000-000000006201',
    '00000000-0000-0000-0000-000000006110',
    '00000000-0000-0000-0000-000000006001',
    (
      (
        (current_setting('test.t6_1.today')::date - 1)::timestamp
        + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    ),
    'scheduled',
    'user',
    '00000000-0000-0000-0000-000000006001',
    true
  ),
  (
    '00000000-0000-0000-0000-000000006202',
    '00000000-0000-0000-0000-000000006109',
    '00000000-0000-0000-0000-000000006001',
    (
      (
        (current_setting('test.t6_1.today')::date - 1)::timestamp
        + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    ),
    'scheduled',
    'user',
    '00000000-0000-0000-0000-000000006001',
    true
  ),
  (
    '00000000-0000-0000-0000-000000006203',
    '00000000-0000-0000-0000-000000006111',
    '00000000-0000-0000-0000-000000006001',
    (
      (
        (current_setting('test.t6_1.today')::date + 1)::timestamp
        + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    ),
    'scheduled',
    'user',
    '00000000-0000-0000-0000-000000006001',
    true
  ),
  (
    '00000000-0000-0000-0000-000000006204',
    '00000000-0000-0000-0000-000000006112',
    '00000000-0000-0000-0000-000000006001',
    (
      (
        (current_setting('test.t6_1.today')::date + 1)::timestamp
        + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    ),
    'scheduled',
    'user',
    '00000000-0000-0000-0000-000000006001',
    true
  ),
  (
    '00000000-0000-0000-0000-000000006205',
    '00000000-0000-0000-0000-000000006117',
    '00000000-0000-0000-0000-000000006001',
    pg_catalog.now() + interval '5 minutes',
    'scheduled',
    'user',
    '00000000-0000-0000-0000-000000006001',
    true
  ),
  (
    '00000000-0000-0000-0000-000000006206',
    '00000000-0000-0000-0000-000000006115',
    '00000000-0000-0000-0000-000000006001',
    (
      (
        (current_setting('test.t6_1.today')::date - 1)::timestamp
        + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    ),
    'scheduled',
    'user',
    '00000000-0000-0000-0000-000000006001',
    true
  ),
  (
    '00000000-0000-0000-0000-000000006207',
    '00000000-0000-0000-0000-000000006116',
    '00000000-0000-0000-0000-000000006001',
    (
      (
        (current_setting('test.t6_1.today')::date - 1)::timestamp
        + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    ),
    'scheduled',
    'user',
    '00000000-0000-0000-0000-000000006001',
    true
  ),
  (
    '00000000-0000-0000-0000-000000006208',
    '00000000-0000-0000-0000-000000006118',
    '00000000-0000-0000-0000-000000006001',
    (
      (
        (current_setting('test.t6_1.weekday')::date + 14)::timestamp
        + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    ),
    'scheduled',
    'user',
    '00000000-0000-0000-0000-000000006001',
    false
  ),
  (
    '00000000-0000-0000-0000-000000006209',
    '00000000-0000-0000-0000-000000006119',
    '00000000-0000-0000-0000-000000006002',
    (
      (
        (current_setting('test.t6_1.weekday')::date + 14)::timestamp
        + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    ),
    'scheduled',
    'user',
    '00000000-0000-0000-0000-000000006002',
    false
  );

insert into public.scheduled_messages (
  contact_id,
  visit_id,
  code,
  scheduled_for
)
values
  (
    '00000000-0000-0000-0000-000000006110',
    '00000000-0000-0000-0000-000000006201',
    'M5',
    pg_catalog.now() - interval '1 day'
  ),
  (
    '00000000-0000-0000-0000-000000006110',
    '00000000-0000-0000-0000-000000006201',
    'M6',
    pg_catalog.now() - interval '1 day'
  ),
  (
    '00000000-0000-0000-0000-000000006109',
    '00000000-0000-0000-0000-000000006202',
    'M5',
    pg_catalog.now() - interval '1 day'
  ),
  (
    '00000000-0000-0000-0000-000000006109',
    '00000000-0000-0000-0000-000000006202',
    'M6',
    pg_catalog.now() - interval '1 day'
  ),
  (
    '00000000-0000-0000-0000-000000006115',
    '00000000-0000-0000-0000-000000006206',
    'M5',
    pg_catalog.now() + interval '1 day'
  ),
  (
    '00000000-0000-0000-0000-000000006115',
    '00000000-0000-0000-0000-000000006206',
    'M6',
    pg_catalog.now() + interval '1 day'
  ),
  (
    '00000000-0000-0000-0000-000000006116',
    '00000000-0000-0000-0000-000000006207',
    'M5',
    pg_catalog.now() + interval '1 day'
  ),
  (
    '00000000-0000-0000-0000-000000006116',
    '00000000-0000-0000-0000-000000006207',
    'M6',
    pg_catalog.now() + interval '1 day'
  );

insert into public.tasks (
  id,
  title,
  type,
  assignee_id,
  due_at,
  origin
)
values
  (
    '00000000-0000-0000-0000-000000006301',
    'Seller A task',
    'call',
    '00000000-0000-0000-0000-000000006001',
    pg_catalog.now(),
    'manual'
  ),
  (
    '00000000-0000-0000-0000-000000006302',
    'Seller B task',
    'call',
    '00000000-0000-0000-0000-000000006002',
    pg_catalog.now(),
    'manual'
  );

insert into public.tasks (
  id,
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  origin
)
values (
  '00000000-0000-0000-0000-000000006303',
  'Lost contact follow-up',
  'call',
  '00000000-0000-0000-0000-000000006116',
  '00000000-0000-0000-0000-000000006001',
  pg_catalog.now(),
  'manual'
);

insert into public.tasks (
  id,
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  status,
  origin,
  completed_at
)
values
  (
    '00000000-0000-0000-0000-000000006304',
    'Open contact task',
    'call',
    '00000000-0000-0000-0000-000000006109',
    '00000000-0000-0000-0000-000000006001',
    pg_catalog.now(),
    'open',
    'manual',
    null
  ),
  (
    '00000000-0000-0000-0000-000000006305',
    'Done contact task',
    'call',
    '00000000-0000-0000-0000-000000006109',
    '00000000-0000-0000-0000-000000006001',
    pg_catalog.now(),
    'done',
    'manual',
    pg_catalog.now()
  );

select is(
  (
    select actor_kind::text
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006116'
      and type = 'task_created'::public.activity_type
      and payload ->> 'task_id' = '00000000-0000-0000-0000-000000006303'
  ),
  'system',
  'system-created tasks use the system activity actor'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where type = 'task_created'::public.activity_type
      and payload ->> 'task_id' = '00000000-0000-0000-0000-000000006301'
  ),
  0,
  'contact-less tasks do not create activities'
);

set local role authenticated;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006101',
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      null,
      '00000000-0000-0000-0000-000000006010'
    )
  $$,
  'seller schedules a visible contact and active product'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000006101'
  ),
  'visit_scheduled'::public.stage_system_kind,
  'schedule_visit moves the contact to Visita agendada'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006101'
      and type = 'visit_scheduled'::public.activity_type
  ),
  1,
  'schedule_visit records one visit_scheduled activity'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006101'
      and type = 'stage_changed'::public.activity_type
  ),
  1,
  'schedule_visit records one stage_changed activity'
);

select is(
  (
    select send_reminder_m6
    from public.visits
    where contact_id = '00000000-0000-0000-0000-000000006101'
      and status = 'scheduled'::public.visit_status
  ),
  false,
  'new visits keep the deprecated reminder field false'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where contact_id = '00000000-0000-0000-0000-000000006101'
      and code = 'M5'::public.automation_code
      and status = 'scheduled'::public.scheduled_message_status
  ),
  1,
  'schedule_visit creates the planned M5 row'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where contact_id = '00000000-0000-0000-0000-000000006101'
      and code = 'M6'::public.automation_code
      and status = 'scheduled'::public.scheduled_message_status
  ),
  0,
  'visit planner creates no M6 row'
);

select lives_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006102',
      (
        (
          (current_setting('test.t6_1.weekday')::date + 1)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      null,
      null,
      60::smallint,
      true
  )
  $$,
  'seller can schedule with the deprecated M6 parameter'
);

select is(
  (
    select send_reminder_m6
    from public.visits
    where contact_id = '00000000-0000-0000-0000-000000006102'
      and status = 'scheduled'::public.visit_status
  ),
  false,
  'schedule_visit ignores the deprecated M6 parameter'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where contact_id = '00000000-0000-0000-0000-000000006102'
      and code = 'M6'::public.automation_code
  ),
  0,
  'schedule_visit with M6 enabled plans no M6'
);

select lives_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006103',
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  'seller can schedule and claim an unassigned contact'
);

select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000006103'
  ),
  '00000000-0000-0000-0000-000000006001'::uuid,
  'schedule_visit uses the existing self-claim update path'
);

reset role;
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006004',
    'role',
    'authenticated'
  )::text,
  true
);
set local role authenticated;
select ok(
  not public.has_permission('contacts.claim')
    and not public.has_permission('contacts.reassign'),
  'the visit booker has neither contacts.claim nor contacts.reassign'
);
select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006120',
      (
        (
          (current_setting('test.t6_1.weekday')::date + 2)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  '42501',
  'Scheduling a visit for an unassigned contact requires contacts.claim',
  'a user without claim cannot schedule a visit for an unassigned contact'
);
select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006121',
      (
        (
          (current_setting('test.t6_1.weekday')::date + 2)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  '42501',
  'Scheduling a visit for an unassigned contact requires contacts.claim',
  'a user without claim cannot schedule a visit for an unassigned AI contact'
);
select ok(
  (
    select contact.assignee_kind = 'none'::public.assignee_kind
      and contact.assignee_user_id is null
      and contact.stage_id = (
        select stage.id
        from public.pipeline_stages as stage
        where stage.system_kind = 'negotiating'
      )
    from public.contacts as contact
    where contact.id = '00000000-0000-0000-0000-000000006120'
  ),
  'the denied visit leaves a none-assigned contact unchanged'
);
select ok(
  (
    select contact.assignee_kind = 'ai'::public.assignee_kind
      and contact.assignee_user_id is null
      and contact.stage_id = (
        select stage.id
        from public.pipeline_stages as stage
        where stage.system_kind = 'negotiating'
      )
    from public.contacts as contact
    where contact.id = '00000000-0000-0000-0000-000000006121'
  ),
  'the denied visit leaves an AI-assigned contact unchanged'
);
select is(
  (
    select count(*)::integer
    from public.visits
    where contact_id in (
      '00000000-0000-0000-0000-000000006120',
      '00000000-0000-0000-0000-000000006121'
    )
  ),
  0,
  'neither denied visit is saved'
);

reset role;
select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006001',
    'role',
    'authenticated'
  )::text,
  true
);
set local role authenticated;

select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006104',
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      '00000000-0000-0000-0000-000000006002'
    )
  $$,
  '42501',
  'Scheduling for another seller requires contacts.reassign',
  'seller cannot schedule a visit for another seller'
);

select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006105',
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  '42501',
  'Contact is not visible',
  'seller cannot schedule a visit for an invisible contact'
);

select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006106',
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  '22023',
  'Won contacts cannot schedule visits',
  'won contacts cannot schedule visits'
);

select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006101',
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  '22023',
  'Contact already has a scheduled visit',
  'a contact cannot have a second scheduled visit'
);

select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006101',
      (
        (
          current_setting('test.t6_1.sunday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  '22023',
  'Visit outside opening hours',
  'Sunday visits are outside opening hours'
);

select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006101',
      (
        (
          current_setting('test.t6_1.saturday')::date::timestamp
          + time '13:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  '22023',
  'Visit outside opening hours',
  'Saturday visits after 12:00 are outside opening hours'
);

select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006101',
      (
        (
          (current_setting('test.t6_1.weekday')::date + 7)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  '22023',
  'Visit outside opening hours',
  'holiday visits are outside opening hours'
);

select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006101',
      pg_catalog.now() - interval '1 day'
    )
  $$,
  '22023',
  'Visit must be scheduled in the future',
  'past visits cannot be scheduled'
);

select throws_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006113',
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      null,
      '00000000-0000-0000-0000-000000006011'
    )
  $$,
  '22023',
  'Product must be active',
  'inactive products cannot be scheduled for a visit'
);

select throws_ok(
  $$
    insert into public.visits (
      contact_id,
      seller_id,
      starts_at
    )
    values (
      '00000000-0000-0000-0000-000000006101',
      '00000000-0000-0000-0000-000000006001',
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      )
    )
  $$,
  '42501',
  'permission denied for table visits',
  'authenticated users cannot insert visits directly'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006003',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006104',
      (
        (
          (current_setting('test.t6_1.weekday')::date + 14)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      '00000000-0000-0000-0000-000000006002'
    )
  $$,
  'manager can schedule a visit for another seller'
);

select is(
  (
    select seller_id
    from public.visits
    where contact_id = '00000000-0000-0000-0000-000000006104'
      and status = 'scheduled'::public.visit_status
  ),
  '00000000-0000-0000-0000-000000006002'::uuid,
  'manager visit is assigned to the selected seller'
);

select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000006104'
  ),
  '00000000-0000-0000-0000-000000006002'::uuid,
  'manager scheduling assigns the contact to the visit seller'
);

reset role;

update public.visits
set starts_at = pg_catalog.now() - interval '1 hour'
where contact_id = '00000000-0000-0000-0000-000000006104'
  and status = 'scheduled'::public.visit_status;

set local role authenticated;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006002',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (
    select count(*)::integer
    from public.visits
    where contact_id = '00000000-0000-0000-0000-000000006104'
      and status = 'scheduled'::public.visit_status
  ),
  1,
  'selected seller can see the manager-scheduled visit'
);

select lives_ok(
  $$
    select public.mark_visit_attended(
      (
        select id
        from public.visits
        where contact_id = '00000000-0000-0000-0000-000000006104'
          and status = 'scheduled'::public.visit_status
      )
    )
  $$,
  'selected seller can mark the manager-scheduled visit attended'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006001',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (
    select count(*)::integer
    from public.visits
    where contact_id = '00000000-0000-0000-0000-000000006104'
  ),
  0,
  'old contact owner cannot see the manager-scheduled visit'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006003',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006114',
      (
        (
          (current_setting('test.t6_1.weekday')::date + 14)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      '00000000-0000-0000-0000-000000006002'
    )
  $$,
  'manager can schedule an unassigned contact for another seller'
);

select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000006114'
  ),
  '00000000-0000-0000-0000-000000006002'::uuid,
  'scheduling an unassigned contact assigns it to the visit seller'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006107',
      (
        (
          current_setting('test.t6_1.weekday')::date::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      null,
      null,
      60::smallint,
      true
    )
  $$,
  'seller schedules the visit that will be rescheduled'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006003',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.reschedule_visit(
      (
        select id
        from public.visits
        where contact_id = '00000000-0000-0000-0000-000000006107'
          and status = 'scheduled'::public.visit_status
      ),
      (
        (
          (current_setting('test.t6_1.weekday')::date + 14)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      '00000000-0000-0000-0000-000000006002'
    )
  $$,
  'reschedule_visit creates a replacement visit'
);

select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-0000-0000-000000006107'
  ),
  '00000000-0000-0000-0000-000000006002'::uuid,
  'rescheduling with another seller reassigns the contact'
);

select is(
  (
    select seller_id
    from public.visits
    where contact_id = '00000000-0000-0000-0000-000000006107'
      and status = 'scheduled'::public.visit_status
  ),
  '00000000-0000-0000-0000-000000006002'::uuid,
  'replacement visit uses the selected seller'
);

select is(
  (
    select status
    from public.visits
    where contact_id = '00000000-0000-0000-0000-000000006107'
      and status = 'rescheduled'::public.visit_status
  ),
  'rescheduled'::public.visit_status,
  'rescheduling marks the old visit as rescheduled'
);

select ok(
  (
    select old_visit.rescheduled_to = new_visit.id
    from public.visits as old_visit
    join public.visits as new_visit
      on new_visit.id = old_visit.rescheduled_to
    where old_visit.contact_id = '00000000-0000-0000-0000-000000006107'
      and old_visit.status = 'rescheduled'::public.visit_status
      and new_visit.status = 'scheduled'::public.visit_status
  ),
  'old visit links to its scheduled replacement'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where visit_id = (
      select id
      from public.visits
      where contact_id = '00000000-0000-0000-0000-000000006107'
        and status = 'rescheduled'::public.visit_status
    )
      and status = 'cancelled'::public.scheduled_message_status
      and skip_reason = 'rescheduled'
  ),
  1,
  'rescheduling cancels the old scheduled message'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where visit_id = (
      select id
      from public.visits
      where contact_id = '00000000-0000-0000-0000-000000006107'
        and status = 'scheduled'::public.visit_status
    )
      and status = 'scheduled'::public.scheduled_message_status
  ),
  1,
  'rescheduled visit gets the M5 confirmation'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006107'
      and type = 'visit_scheduled'::public.activity_type
      and payload ? 'rescheduled_from'
  ),
  1,
  'rescheduling records one visit_scheduled activity with rescheduled_from'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.schedule_visit(
      '00000000-0000-0000-0000-000000006108',
      (
        (
          (current_setting('test.t6_1.weekday')::date + 1)::timestamp
          + time '10:00'
        ) at time zone 'America/Sao_Paulo'
      ),
      null,
      null,
      60::smallint,
      true
    )
  $$,
  'seller schedules the visit that will be cancelled'
);

select lives_ok(
  $$
    select public.cancel_visit(
      (
        select id
        from public.visits
        where contact_id = '00000000-0000-0000-0000-000000006108'
          and status = 'scheduled'::public.visit_status
      ),
      'Cliente pediu reagendamento'
    )
  $$,
  'cancel_visit cancels a scheduled visit'
);

select is(
  (
    select status
    from public.visits
    where contact_id = '00000000-0000-0000-0000-000000006108'
  ),
  'cancelled'::public.visit_status,
  'cancel_visit stores the cancelled status'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where visit_id = (
      select id
      from public.visits
      where contact_id = '00000000-0000-0000-0000-000000006108'
    )
      and status = 'cancelled'::public.scheduled_message_status
      and skip_reason = 'visit_cancelled'
  ),
  1,
  'cancel_visit cancels the M5 confirmation with the visit_cancelled reason'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000006108'
  ),
  'negotiating'::public.stage_system_kind,
  'cancel_visit returns the contact to Em negociação'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006108'
      and type = 'visit_cancelled'::public.activity_type
  ),
  1,
  'cancel_visit records one visit_cancelled activity'
);

select lives_ok(
  $$
    select public.mark_visit_attended(
      '00000000-0000-0000-0000-000000006201'
    )
  $$,
  'mark_visit_attended closes a visit from today or earlier'
);

select is(
  (
    select status
    from public.visits
    where id = '00000000-0000-0000-0000-000000006201'
  ),
  'attended'::public.visit_status,
  'mark_visit_attended stores the attended status'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000006110'
  ),
  'attended'::public.stage_system_kind,
  'mark_visit_attended moves the contact to Compareceu'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where visit_id = '00000000-0000-0000-0000-000000006201'
      and status = 'cancelled'::public.scheduled_message_status
      and skip_reason = 'visit_closed'
  ),
  2,
  'mark_visit_attended cancels outstanding messages'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006110'
      and type = 'visit_attended'::public.activity_type
  ),
  1,
  'mark_visit_attended records one visit_attended activity'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006003',
    'role',
    'authenticated'
  )::text,
  true
);

update public.contacts
set assignee_kind = 'user'::public.assignee_kind,
    assignee_user_id = '00000000-0000-0000-0000-000000006002'
where id = '00000000-0000-0000-0000-000000006109';

select is(
  (
    select assignee_id
    from public.tasks
    where id = '00000000-0000-0000-0000-000000006304'
  ),
  '00000000-0000-0000-0000-000000006002'::uuid,
  'contact reassignment moves its open task to the new owner'
);

select is(
  (
    select assignee_id
    from public.tasks
    where id = '00000000-0000-0000-0000-000000006305'
  ),
  '00000000-0000-0000-0000-000000006001'::uuid,
  'contact reassignment leaves its done task with the old owner'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006002',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  public.mark_visit_no_show('00000000-0000-0000-0000-000000006202') is not null,
  true,
  'mark_visit_no_show returns the created task id'
);

select is(
  (
    select status
    from public.visits
    where id = '00000000-0000-0000-0000-000000006202'
  ),
  'no_show'::public.visit_status,
  'mark_visit_no_show stores the no_show status'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000006109'
  ),
  'negotiating'::public.stage_system_kind,
  'mark_visit_no_show returns the contact to Em negociação'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where visit_id = '00000000-0000-0000-0000-000000006202'
      and status = 'cancelled'::public.scheduled_message_status
      and skip_reason = 'visit_closed'
  ),
  2,
  'mark_visit_no_show cancels outstanding messages'
);

select ok(
  exists (
    select 1
    from public.tasks as task
    where task.dedupe_key = 'no_show:00000000-0000-0000-0000-000000006202'
      and task.title = 'Reagendar visita de (11) 98765-4321'
      and task.type = 'whatsapp'::public.task_type
      and task.contact_id = '00000000-0000-0000-0000-000000006109'
      and task.assignee_id = '00000000-0000-0000-0000-000000006002'
      and task.due_at <= pg_catalog.now()
      and task.priority = 'high'::public.task_priority
      and task.status = 'open'::public.task_status
      and task.origin = 'no_show'::public.task_origin
      and task.visit_id = '00000000-0000-0000-0000-000000006202'
  ),
  'no-show creates the expected high-priority deduplicated WhatsApp task'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006109'
      and type = 'task_created'::public.activity_type
      and payload ->> 'task_id' = (
        select id::text
        from public.tasks
        where dedupe_key = 'no_show:00000000-0000-0000-0000-000000006202'
      )
  ),
  1,
  'no-show task creation records a task_created activity'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006109'
      and type = 'visit_no_show'::public.activity_type
      and payload ->> 'task_id' = (
        select id::text
        from public.tasks
        where dedupe_key = 'no_show:00000000-0000-0000-0000-000000006202'
      )
  ),
  1,
  'mark_visit_no_show records one activity linked to its task'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006001',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (
    select count(*)::integer
    from public.tasks
    where dedupe_key = 'no_show:00000000-0000-0000-0000-000000006202'
  ),
  0,
  'old contact owner cannot read the no-show task'
);

select lives_ok(
  $$
    select public.mark_won(
      '00000000-0000-0000-0000-000000006115',
      '00000000-0000-0000-0000-000000006010',
      '00000000-0000-0000-0000-000000006012',
      1000,
      'pix',
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
    )
  $$,
  'mark_won succeeds with a scheduled visit'
);

select is(
  (
    select status
    from public.visits
    where id = '00000000-0000-0000-0000-000000006206'
  ),
  'scheduled'::public.visit_status,
  'mark_won leaves the scheduled visit available for attendance'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where visit_id = '00000000-0000-0000-0000-000000006206'
      and status = 'cancelled'::public.scheduled_message_status
      and skip_reason = 'contact_won'
  ),
  2,
  'mark_won cancels scheduled visit messages'
);

select lives_ok(
  $$
    select public.mark_visit_attended(
      '00000000-0000-0000-0000-000000006206'
    )
  $$,
  'mark_visit_attended succeeds for a Won contact'
);

select is(
  (
    select status
    from public.visits
    where id = '00000000-0000-0000-0000-000000006206'
  ),
  'attended'::public.visit_status,
  'Won contact visit is marked attended'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000006115'
  ),
  'won'::public.stage_system_kind,
  'mark_visit_attended keeps the contact Won'
);

select lives_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000006116',
      (select id from public.lost_reasons where system_kind = 'other')
    )
  $$,
  'mark_lost succeeds with a scheduled visit and open task'
);

select is(
  (
    select status
    from public.visits
    where id = '00000000-0000-0000-0000-000000006207'
  ),
  'cancelled'::public.visit_status,
  'mark_lost cancels the scheduled visit'
);

select is(
  (
    select cancel_reason
    from public.visits
    where id = '00000000-0000-0000-0000-000000006207'
  ),
  'contact_lost',
  'mark_lost records the visit contact_lost reason'
);

select is(
  (
    select count(*)::integer
    from public.scheduled_messages
    where visit_id = '00000000-0000-0000-0000-000000006207'
      and status = 'cancelled'::public.scheduled_message_status
      and skip_reason = 'contact_lost'
  ),
  2,
  'mark_lost cancels scheduled visit messages'
);

select is(
  (
    select status
    from public.tasks
    where id = '00000000-0000-0000-0000-000000006303'
  ),
  'cancelled'::public.task_status,
  'mark_lost cancels open contact tasks'
);

select throws_ok(
  $$
    select public.mark_visit_attended(
      '00000000-0000-0000-0000-000000006203'
    )
  $$,
  '22023',
  'Visit has not happened yet',
  'mark_visit_attended rejects a future local-day visit'
);

select throws_ok(
  $$
    select public.mark_visit_no_show(
      '00000000-0000-0000-0000-000000006204'
    )
  $$,
  '22023',
  'Visit has not happened yet',
  'mark_visit_no_show rejects a future local-day visit'
);

select is(
  (
    select status
    from public.visits
    where id = '00000000-0000-0000-0000-000000006204'
  ),
  'scheduled'::public.visit_status,
  'future no-show rejection leaves the visit scheduled'
);

select is(
  (
    select count(*)::integer
    from public.tasks
    where visit_id = '00000000-0000-0000-0000-000000006204'
  ),
  0,
  'future no-show rejection creates no task'
);

select throws_ok(
  $$
    select public.mark_visit_no_show(
      '00000000-0000-0000-0000-000000006205'
    )
  $$,
  '22023',
  'Visit has not started yet',
  'no-show is rejected before a visit later today starts'
);

select is(
  (
    select status
    from public.visits
    where id = '00000000-0000-0000-0000-000000006205'
  ),
  'scheduled'::public.visit_status,
  'early no-show rejection leaves the visit scheduled'
);

select is(
  (
    select count(*)::integer
    from public.tasks
    where visit_id = '00000000-0000-0000-0000-000000006205'
  ),
  0,
  'early no-show rejection creates no task'
);

select is(
  (
    select count(*)::integer
    from public.tasks
    where id in (
      '00000000-0000-0000-0000-000000006301',
      '00000000-0000-0000-0000-000000006302'
    )
  ),
  1,
  'seller sees only their own tasks'
);

select lives_ok(
  $$
    update public.tasks
    set status = 'done'
    where id = '00000000-0000-0000-0000-000000006302'
  $$,
  'seller update of another seller task affects no rows'
);

select lives_ok(
  $$
    insert into public.tasks (title, type, assignee_id, due_at)
    values (
      'Seller own task',
      'call',
      '00000000-0000-0000-0000-000000006001',
      pg_catalog.now()
    )
  $$,
  'active seller can insert a task assigned to themselves'
);

select throws_ok(
  $$
    insert into public.tasks (title, type, assignee_id, due_at)
    values (
      'Seller other task',
      'call',
      '00000000-0000-0000-0000-000000006002',
      pg_catalog.now()
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "tasks"',
  'seller cannot insert a task assigned to another seller'
);

select throws_ok(
  $$
    insert into public.tasks (title, type, assignee_id, due_at, origin)
    values (
      'Seller system task',
      'call',
      '00000000-0000-0000-0000-000000006001',
      pg_catalog.now(),
      'no_show'
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "tasks"',
  'seller cannot insert a no-show task'
);

select throws_ok(
  $$
    insert into public.tasks (
      title,
      type,
      assignee_id,
      due_at,
      dedupe_key
    )
    values (
      'Seller deduplicated task',
      'call',
      '00000000-0000-0000-0000-000000006001',
      pg_catalog.now(),
      'seller-system-task'
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "tasks"',
  'seller cannot insert a task with a dedupe key'
);

select throws_ok(
  $$
    update public.tasks
    set origin = 'no_show'
    where id = '00000000-0000-0000-0000-000000006301'
  $$,
  '42501',
  'permission denied for table tasks',
  'seller cannot update task origin'
);

select throws_ok(
  $$
    update public.tasks
    set dedupe_key = 'seller-system-task'
    where id = '00000000-0000-0000-0000-000000006301'
  $$,
  '42501',
  'permission denied for table tasks',
  'seller cannot update task dedupe key'
);

select lives_ok(
  $$
    update public.tasks
    set status = 'done',
        completed_at = pg_catalog.now()
    where id = '00000000-0000-0000-0000-000000006301'
  $$,
  'assignee can mark their task done'
);

select is(
  (
    select status
    from public.tasks
    where id = '00000000-0000-0000-0000-000000006301'
  ),
  'done'::public.task_status,
  'assignee task completion is saved'
);

insert into public.tasks (
  id,
  title,
  type,
  contact_id,
  assignee_id,
  due_at
)
values (
  '00000000-0000-0000-0000-000000006306',
  'Task activity test',
  'call',
  '00000000-0000-0000-0000-000000006116',
  '00000000-0000-0000-0000-000000006001',
  pg_catalog.now()
);

select is(
  (
    select actor_kind::text
    from public.activities
    where type = 'task_created'::public.activity_type
      and payload ->> 'task_id' = '00000000-0000-0000-0000-000000006306'
  ),
  'user',
  'task creation uses the authenticated user actor'
);

select is(
  (
    select actor_id
    from public.activities
    where type = 'task_created'::public.activity_type
      and payload ->> 'task_id' = '00000000-0000-0000-0000-000000006306'
  ),
  '00000000-0000-0000-0000-000000006001'::uuid,
  'task creation records the authenticated user id'
);

select is(
  (
    select payload
    from public.activities
    where type = 'task_created'::public.activity_type
      and payload ->> 'task_id' = '00000000-0000-0000-0000-000000006306'
  ),
  (
    select pg_catalog.jsonb_build_object(
      'task_id', task.id,
      'title', task.title,
      'type', task.type,
      'due_at', task.due_at
    )
    from public.tasks as task
    where task.id = '00000000-0000-0000-0000-000000006306'
  ),
  'task creation activity stores the task payload'
);

update public.tasks
set status = 'done'
where id = '00000000-0000-0000-0000-000000006306';

select ok(
  (
    select completed_at is not null
    from public.tasks
    where id = '00000000-0000-0000-0000-000000006306'
  ),
  'completing a task sets completed_at'
);

select is(
  (
    select payload
    from public.activities
    where type = 'task_done'::public.activity_type
      and payload ->> 'task_id' = '00000000-0000-0000-0000-000000006306'
  ),
  pg_catalog.jsonb_build_object(
    'task_id', '00000000-0000-0000-0000-000000006306'::uuid,
    'title', 'Task activity test'
  ),
  'task completion activity stores the task payload'
);

update public.tasks
set status = 'open'
where id = '00000000-0000-0000-0000-000000006306';

select is(
  (
    select completed_at
    from public.tasks
    where id = '00000000-0000-0000-0000-000000006306'
  ),
  null::timestamptz,
  'reopening a task clears completed_at'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006003',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (
    select count(*)::integer
    from public.tasks
    where id in (
      '00000000-0000-0000-0000-000000006301',
      '00000000-0000-0000-0000-000000006302'
    )
  ),
  2,
  'manager sees all tasks'
);

select is(
  (
    select status
    from public.tasks
    where id = '00000000-0000-0000-0000-000000006302'
  ),
  'open'::public.task_status,
  'seller cannot complete another seller task'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006001',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (
    select template
    from public.automation_messages
    where code = 'M5'::public.automation_code
  ),
  'Bom dia, {name}! Passando para confirmar sua visita hoje às {time} na {store_name}. Qualquer coisa é só chamar por aqui.',
  'seller can read the active automation template'
);

select throws_ok(
  $$
    update public.automation_messages
    set template = 'Seller cannot change this template'
    where code = 'M5'::public.automation_code
  $$,
  '42501',
  'permission denied for table automation_messages',
  'seller cannot update an automation template'
);

select is(
  (
    select template
    from public.automation_messages
    where code = 'M5'::public.automation_code
  ),
  'Bom dia, {name}! Passando para confirmar sua visita hoje às {time} na {store_name}. Qualquer coisa é só chamar por aqui.',
  'seller cannot update an automation template'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006003',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.update_automation_message(
      'M5',
      true,
      'Manager updated template',
      '{"at":"08:00"}'
    )
  $$,
  'manager can update an automation template'
);

select is(
  (
    select template
    from public.automation_messages
    where code = 'M5'::public.automation_code
  ),
  'Manager updated template',
  'manager template update is saved'
);

select throws_ok(
  $$
    update public.automation_messages
    set send_mode = 'assisted'::public.automation_send_mode
    where code = 'M5'::public.automation_code
  $$,
  '42501',
  'permission denied for table automation_messages',
  'manager cannot update automation send mode'
);

select throws_ok(
  $$
    update public.automation_messages
    set code = 'M7'::public.automation_code
    where code = 'M5'::public.automation_code
  $$,
  '42501',
  'permission denied for table automation_messages',
  'manager cannot update automation code'
);

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.confirm_visit(
      '00000000-0000-0000-0000-000000006208'
    )
  $$,
  'seller can confirm a scheduled visit'
);

select ok(
  (
    select confirmed_at is not null
    from public.visits
    where id = '00000000-0000-0000-0000-000000006208'
  ),
  'confirmation timestamp is set'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006118'
      and type = 'visit_confirmed'::public.activity_type
  ),
  1,
  'confirmation records one activity'
);

select lives_ok(
  $$
    select public.confirm_visit(
      '00000000-0000-0000-0000-000000006208'
    )
  $$,
  'confirm_visit is idempotent'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = '00000000-0000-0000-0000-000000006118'
      and type = 'visit_confirmed'::public.activity_type
  ),
  1,
  'idempotent confirmation does not duplicate activity'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000006118'
  ),
  'negotiating'::public.stage_system_kind,
  'confirm_visit does not change the contact stage'
);

select set_config(
  'test.t6_2.rescheduled_visit_id',
  public.reschedule_visit(
    '00000000-0000-0000-0000-000000006208',
    (
      (
        (current_setting('test.t6_1.weekday')::date + 21)::timestamp
        + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    ),
    null,
    false
  )::text,
  true
);

select ok(
  (
    select confirmed_at is null
    from public.visits
    where id = current_setting('test.t6_2.rescheduled_visit_id')::uuid
  ),
  'rescheduled visit starts unconfirmed'
);

select throws_ok(
  $$
    select public.confirm_visit(
      '00000000-0000-0000-0000-000000006208'
    )
  $$,
  '22023',
  'Visit is not scheduled',
  'cannot confirm a rescheduled visit'
);

select throws_ok(
  $$
    select public.confirm_visit(
      '00000000-0000-0000-0000-000000006209'
    )
  $$,
  '42501',
  'Visit is not visible',
  'seller cannot confirm an invisible visit'
);

select throws_ok(
  $$
    update public.visits
    set confirmed_at = pg_catalog.now()
    where id = '00000000-0000-0000-0000-000000006208'
  $$,
  '42501',
  'permission denied for table visits',
  'seller cannot update visit confirmation directly'
);

select ok(
  exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'visits'
  )
  and exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'tasks'
  ),
  'visits and tasks are enabled for Realtime'
);

select * from finish();
rollback;
