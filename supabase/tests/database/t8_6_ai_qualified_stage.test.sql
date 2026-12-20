begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values (
  '00000000-0000-4000-8000-000000021001',
  'qualified-stage-seller@example.test',
  '{"role":"seller"}',
  '{"full_name":"Test Seller"}'
);

update public.profiles
set rr_enabled = false
where rr_enabled;

update public.profiles
set rr_enabled = true,
    rr_order = 1
where id = '00000000-0000-4000-8000-000000021001';

select set_config('app.demo_seed', 'on', true);

insert into public.contacts (
  id,
  stage_id,
  assignee_kind,
  assignee_user_id,
  opt_out,
  status,
  is_demo
)
values
  (
    '00000000-0000-4000-8000-000000021101',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000021102',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000021103',
    (
      select id
      from public.pipeline_stages
      where system_kind = 'visit_scheduled'
    ),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000021104',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000021105',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000021106',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    true
  ),
  (
    '00000000-0000-4000-8000-000000021107',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000021108',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  );

select set_config('app.demo_seed', 'off', true);

insert into public.conversations (id, channel_id, contact_id)
values
  (
    '00000000-0000-4000-8000-000000021201',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000021101'
  ),
  (
    '00000000-0000-4000-8000-000000021202',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000021102'
  ),
  (
    '00000000-0000-4000-8000-000000021203',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000021103'
  ),
  (
    '00000000-0000-4000-8000-000000021204',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000021104'
  ),
  (
    '00000000-0000-4000-8000-000000021205',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000021105'
  ),
  (
    '00000000-0000-4000-8000-000000021206',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000021106'
  ),
  (
    '00000000-0000-4000-8000-000000021207',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000021107'
  ),
  (
    '00000000-0000-4000-8000-000000021208',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000021108'
  );

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000021201',
      'qualified',
      true,
      null,
      null,
      null
    )
  $$,
  'qualified handoff succeeds from presales'
);

select ok(
  (
    select contact.stage_id = stage.id
      and contact.assignee_kind = 'user'::public.assignee_kind
      and contact.assignee_user_id = '00000000-0000-4000-8000-000000021001'
      and contact.handoff_at is not null
    from public.contacts as contact
    cross join public.pipeline_stages as stage
    where contact.id = '00000000-0000-4000-8000-000000021101'
      and stage.system_kind = 'qualified'
  ),
  'qualified handoff assigns the seller and moves to Qualificado'
);

select is(
  (
    select count(*)::integer
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-4000-8000-000000021101'
      and notification.user_id = '00000000-0000-4000-8000-000000021001'
      and notification.type = 'handoff'::public.notification_type
  ),
  1,
  'qualified handoff notifies the assigned seller'
);

select ok(
  exists (
    select 1
    from public.messages as message
    where message.conversation_id = '00000000-0000-4000-8000-000000021201'
      and message.sender_kind = 'system'::public.sender_kind
  )
  and exists (
    select 1
    from public.activities as activity
    where activity.contact_id = '00000000-0000-4000-8000-000000021101'
      and activity.type = 'ai_handoff'::public.activity_type
  ),
  'qualified handoff preserves the system message and handoff activity'
);

select is(
  (
    select activity.payload ->> 'to_name'
    from public.activities as activity
    where activity.contact_id = '00000000-0000-4000-8000-000000021101'
      and activity.type = 'stage_changed'::public.activity_type
  ),
  'Qualificado',
  'qualified handoff records the stage change in contact history'
);

select is(
  (
    select activity.actor_kind::text
    from public.activities as activity
    where activity.contact_id = '00000000-0000-4000-8000-000000021101'
      and activity.type = 'stage_changed'::public.activity_type
  ),
  'ai',
  'qualified stage history is attributed to the AI'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000021202',
      'price_question',
      false,
      null,
      null,
      null
    )
  $$,
  'price-question handoff succeeds'
);

select is(
  (
    select contact.stage_id
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000021102'
  ),
  (
    select stage.id
    from public.pipeline_stages as stage
    where stage.phase = 'sales'::public.pipeline_phase
      and stage.active
      and stage.system_kind is distinct from 'won'::public.stage_system_kind
      and stage.system_kind is distinct from 'lost'::public.stage_system_kind
    order by stage.position, stage.id
    limit 1
  ),
  'price-question handoff still moves to the first sales stage'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000021203',
      'qualified',
      true,
      null,
      null,
      null
    )
  $$,
  'qualified handoff succeeds for a scheduled visit'
);

select is(
  (
    select contact.stage_id
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000021103'
  ),
  (
    select stage.id
    from public.pipeline_stages as stage
    where stage.system_kind = 'visit_scheduled'
  ),
  'qualified handoff does not move a contact out of Visita agendada'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000021208',
      'qualified',
      false,
      null,
      null,
      null
    )
  $$,
  'incomplete qualified handoff succeeds'
);

select is(
  (
    select contact.stage_id
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000021108'
  ),
  (
    select stage.id
    from public.pipeline_stages as stage
    where stage.phase = 'sales'::public.pipeline_phase
      and stage.active
      and stage.system_kind is distinct from 'won'::public.stage_system_kind
      and stage.system_kind is distinct from 'lost'::public.stage_system_kind
    order by stage.position, stage.id
    limit 1
  ),
  'incomplete qualified handoff moves to the first sales stage'
);

select is(
  public.ai_mark_qualified('00000000-0000-4000-8000-000000021204'),
  true,
  'ai_mark_qualified moves a presales contact'
);

select is(
  public.ai_mark_qualified('00000000-0000-4000-8000-000000021204'),
  false,
  'a repeated ai_mark_qualified call is a no-op'
);

select is(
  (
    select contact.stage_id
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000021104'
  ),
  (
    select stage.id
    from public.pipeline_stages as stage
    where stage.system_kind = 'qualified'
  ),
  'ai_mark_qualified leaves the contact in Qualificado'
);

select is(
  (
    select count(*)::integer
    from public.activities as activity
    where activity.contact_id = '00000000-0000-4000-8000-000000021104'
      and activity.type = 'stage_changed'::public.activity_type
  ),
  1,
  'ai_mark_qualified logs only one stage change'
);

select is(
  (
    select activity.actor_kind::text
    from public.activities as activity
    where activity.contact_id = '00000000-0000-4000-8000-000000021104'
      and activity.type = 'stage_changed'::public.activity_type
  ),
  'ai',
  'ai_mark_qualified attributes the stage change to the AI'
);

select set_config(
  'app.anonymizing_contact',
  '00000000-0000-4000-8000-000000021105',
  true
);
update public.contacts
set anonymized_at = pg_catalog.now()
where id = '00000000-0000-4000-8000-000000021105';
select set_config('app.anonymizing_contact', '', true);

select is(
  public.ai_mark_qualified('00000000-0000-4000-8000-000000021205'),
  false,
  'ai_mark_qualified is a no-op for anonymized contacts'
);

select is(
  public.ai_mark_qualified('00000000-0000-4000-8000-000000021206'),
  false,
  'ai_mark_qualified is a no-op for demo contacts'
);

select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.ai_mark_qualified(uuid)',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'public.ai_mark_qualified(uuid)',
    'EXECUTE'
  )
  and pg_catalog.has_function_privilege(
    'service_role',
    'public.ai_mark_qualified(uuid)',
    'EXECUTE'
  ),
  'only service_role can execute ai_mark_qualified'
);

alter table public.pipeline_stages
disable trigger pipeline_stages_guard_system_fields;

update public.pipeline_stages
set active = false
where system_kind = 'qualified';

alter table public.pipeline_stages
enable trigger pipeline_stages_guard_system_fields;

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000021207',
      'qualified',
      true,
      null,
      null,
      null
    )
  $$,
  'qualified handoff succeeds when no active qualified stage exists'
);

select is(
  (
    select contact.stage_id
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000021107'
  ),
  (
    select stage.id
    from public.pipeline_stages as stage
    where stage.system_kind = 'new_lead'
  ),
  'qualified handoff leaves the stage unchanged when no active qualified stage exists'
);

select finish();
rollback;
