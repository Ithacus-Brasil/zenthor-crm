begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.roles (key, name_pt, is_system)
values
  ('handoff_reassign', 'Handoff Reassign', false),
  ('handoff_no_reassign', 'Handoff No Reassign', false);

insert into public.role_permissions (role_key, permission_key)
values ('handoff_reassign', 'contacts.reassign');

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-4000-8000-000000029001',
    'disqualified-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Test Seller"}'
  ),
  (
    '00000000-0000-4000-8000-000000029002',
    'disqualified-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Test Admin"}'
  ),
  (
    '00000000-0000-4000-8000-000000029003',
    'handoff-reassign@example.test',
    '{"role":"handoff_reassign"}',
    '{"full_name":"Handoff Reassign"}'
  ),
  (
    '00000000-0000-4000-8000-000000029004',
    'handoff-no-reassign@example.test',
    '{"role":"handoff_no_reassign"}',
    '{"full_name":"Handoff No Reassign"}'
  );

update public.profiles
set rr_enabled = false
where rr_enabled;

update public.profiles
set rr_enabled = true,
    rr_order = 1
where id = '00000000-0000-4000-8000-000000029001';

select ok(
  (
    select disqualified.active
      and disqualified.phase = 'presales'::public.pipeline_phase
      and disqualified.position = ai_handling.position + 1
      and qualified.position = disqualified.position + 1
    from public.pipeline_stages as disqualified
    join public.pipeline_stages as ai_handling
      on ai_handling.system_kind = 'ai_handling'::public.stage_system_kind
    join public.pipeline_stages as qualified
      on qualified.system_kind = 'qualified'::public.stage_system_kind
    where disqualified.system_kind = 'disqualified'::public.stage_system_kind
  ),
  'Desqualificado is active between IA atendendo and Qualificado'
);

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
    '00000000-0000-4000-8000-000000029101',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029102',
    null,
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029103',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029104',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029105',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029106',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029107',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029108',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029109',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029110',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-4000-8000-000000029001',
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029111',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'ai',
    null,
    false,
    'lead',
    false
  ),
  (
    '00000000-0000-4000-8000-000000029114',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'ai',
    null,
    false,
    'lead',
    false
  );

select set_config('app.demo_seed', 'off', true);

insert into public.conversations (id, channel_id, contact_id)
values
  (
    '00000000-0000-4000-8000-000000029201',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029101'
  ),
  (
    '00000000-0000-4000-8000-000000029202',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029102'
  ),
  (
    '00000000-0000-4000-8000-000000029203',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029103'
  ),
  (
    '00000000-0000-4000-8000-000000029204',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029104'
  ),
  (
    '00000000-0000-4000-8000-000000029205',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029105'
  ),
  (
    '00000000-0000-4000-8000-000000029206',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029106'
  ),
  (
    '00000000-0000-4000-8000-000000029207',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029107'
  ),
  (
    '00000000-0000-4000-8000-000000029208',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029108'
  ),
  (
    '00000000-0000-4000-8000-000000029209',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029109'
  ),
  (
    '00000000-0000-4000-8000-000000029210',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029110'
  ),
  (
    '00000000-0000-4000-8000-000000029211',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029111'
  ),
  (
    '00000000-0000-4000-8000-000000029214',
    (select id from public.channels order by created_at, id limit 1),
    '00000000-0000-4000-8000-000000029114'
  );

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029201',
      'financing',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'financing handoff succeeds'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029202',
      'wrong_number',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'wrong-number handoff succeeds for a contact outside the pipeline'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029203',
      'spam',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'spam handoff succeeds'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029204',
      'no_interest',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'no-interest handoff succeeds'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029205',
      'just_curious',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'just-curious handoff succeeds'
);

select is(
  (
    select count(*)::integer
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id in (
      '00000000-0000-4000-8000-000000029101',
      '00000000-0000-4000-8000-000000029102',
      '00000000-0000-4000-8000-000000029103',
      '00000000-0000-4000-8000-000000029104',
      '00000000-0000-4000-8000-000000029105'
    )
      and stage.system_kind = 'disqualified'::public.stage_system_kind
      and contact.assignee_kind = 'user'::public.assignee_kind
      and contact.assignee_user_id = '00000000-0000-4000-8000-000000029001'
      and contact.handoff_alert_at is null
  ),
  5,
  'all five disqualifying reasons assign the seller, pause alerts, and enter Desqualificado'
);

select is(
  (
    select count(*)::integer
    from public.conversations
    where id in (
      '00000000-0000-4000-8000-000000029201',
      '00000000-0000-4000-8000-000000029202',
      '00000000-0000-4000-8000-000000029203',
      '00000000-0000-4000-8000-000000029204',
      '00000000-0000-4000-8000-000000029205'
    )
      and ai_paused
  ),
  5,
  'all five disqualifying handoffs pause AI'
);

select is(
  (
    select count(*)::integer
    from public.tasks as task
    join public.contacts as contact on contact.id = task.contact_id
    where contact.id in (
      '00000000-0000-4000-8000-000000029101',
      '00000000-0000-4000-8000-000000029102',
      '00000000-0000-4000-8000-000000029103',
      '00000000-0000-4000-8000-000000029104',
      '00000000-0000-4000-8000-000000029105'
    )
      and task.title = 'Revisar contato desqualificado'
      and task.status = 'open'::public.task_status
      and task.assignee_id = '00000000-0000-4000-8000-000000029001'
      and task.origin = 'manual'::public.task_origin
      and task.due_at = contact.handoff_at
      and task.dedupe_key like 'disqualified-review:%'
  ),
  5,
  'each selected seller receives one due-now review task'
);

select ok(
  (
    select count(*) = 5
      and bool_and(notification.body like expected.label)
    from (
      values
        (
          '00000000-0000-4000-8000-000000029101'::uuid,
          '%Insiste em financiamento%'
        ),
        (
          '00000000-0000-4000-8000-000000029102'::uuid,
          '%Número errado%'
        ),
        (
          '00000000-0000-4000-8000-000000029103'::uuid,
          '%Spam%'
        ),
        (
          '00000000-0000-4000-8000-000000029104'::uuid,
          '%Sem interesse%'
        ),
        (
          '00000000-0000-4000-8000-000000029105'::uuid,
          '%Só curiosidade%'
        )
    ) as expected(contact_id, label)
    join public.notifications as notification
      on notification.contact_id = expected.contact_id
      and notification.user_id = '00000000-0000-4000-8000-000000029001'
      and notification.type = 'handoff'::public.notification_type
  ),
  'handoff notifications use the required labels for all disqualifying reasons'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id in (
      '00000000-0000-4000-8000-000000029101',
      '00000000-0000-4000-8000-000000029102',
      '00000000-0000-4000-8000-000000029103',
      '00000000-0000-4000-8000-000000029104',
      '00000000-0000-4000-8000-000000029105'
    )
      and type = 'ai_handoff'::public.activity_type
  ),
  5,
  'disqualifying handoffs preserve the AI handoff activity'
);

select is(
  (
    select count(*)::integer
    from public.messages
    where conversation_id in (
      '00000000-0000-4000-8000-000000029201',
      '00000000-0000-4000-8000-000000029202',
      '00000000-0000-4000-8000-000000029203',
      '00000000-0000-4000-8000-000000029204',
      '00000000-0000-4000-8000-000000029205'
    )
      and sender_kind = 'system'::public.sender_kind
  ),
  5,
  'disqualifying handoffs preserve the system message'
);

select is(
  (
    select already_handed_off
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029201',
      'financing',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  ),
  true,
  'repeated handoff reports that the contact was already handed off'
);

select is(
  (
    select count(*)::integer
    from public.tasks
    where contact_id = '00000000-0000-4000-8000-000000029101'
      and title = 'Revisar contato desqualificado'
  ),
  1,
  'repeated handoff does not duplicate the review task'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029206',
      'other_city',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'other-city handoff retains the existing routing'
);

select ok(
  (
    select contact.stage_id = (
        select stage.id
        from public.pipeline_stages as stage
        where stage.phase = 'sales'::public.pipeline_phase
          and stage.active
          and stage.system_kind is distinct from 'won'::public.stage_system_kind
          and stage.system_kind is distinct from 'lost'::public.stage_system_kind
        order by stage.position, stage.id
        limit 1
      )
      and contact.handoff_alert_at is not null
      and not exists (
        select 1
        from public.tasks as task
        where task.contact_id = contact.id
          and task.title = 'Revisar contato desqualificado'
      )
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000029106'
  ),
  'other_city still moves to the first sales stage with its alert and no review task'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029207',
      'financing',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'financing handoff succeeds for a sales-phase contact'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000029107'
  ),
  'negotiating'::public.stage_system_kind,
  'disqualifying handoff never pulls a sales-phase contact back to presales'
);

alter table public.pipeline_stages
  disable trigger pipeline_stages_guard_system_fields;
update public.pipeline_stages
set active = false
where system_kind = 'disqualified'::public.stage_system_kind;
alter table public.pipeline_stages
  enable trigger pipeline_stages_guard_system_fields;

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029208',
      'spam',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'disqualifying handoff succeeds when Desqualificado is inactive'
);

select ok(
  (
    select stage.system_kind is distinct from 'disqualified'::public.stage_system_kind
      and stage.phase = 'sales'::public.pipeline_phase
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000029108'
  ),
  'inactive Desqualificado falls back to the first sales stage'
);

alter table public.pipeline_stages
  disable trigger pipeline_stages_guard_system_fields;
update public.pipeline_stages
set active = true
where system_kind = 'disqualified'::public.stage_system_kind;
alter table public.pipeline_stages
  enable trigger pipeline_stages_guard_system_fields;

update public.profiles
set rr_enabled = false
where id = '00000000-0000-4000-8000-000000029001';

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029209',
      'spam',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'disqualifying handoff succeeds when no seller is available'
);

select ok(
  (
    select stage.system_kind = 'disqualified'::public.stage_system_kind
      and contact.assignee_kind = 'none'::public.assignee_kind
      and contact.handoff_alert_at is null
      and not exists (
        select 1
        from public.tasks as task
        where task.contact_id = contact.id
          and task.title = 'Revisar contato desqualificado'
      )
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000029109'
  ),
  'no seller means no review task or handoff alert'
);

update public.profiles
set rr_enabled = true,
    rr_order = 1
where id = '00000000-0000-4000-8000-000000029001';

select set_config('app.demo_seed', 'on', true);

insert into public.contacts (
  id,
  stage_id,
  assignee_kind,
  assignee_user_id,
  status,
  is_demo
)
values (
  '00000000-0000-4000-8000-000000029113',
  (select id from public.pipeline_stages where system_kind = 'new_lead'),
  'none',
  null,
  'lead',
  false
);

select set_config('app.demo_seed', 'off', true);

insert into public.conversations (id, channel_id, contact_id)
values (
  '00000000-0000-4000-8000-000000029212',
  (select id from public.channels order by created_at, id limit 1),
  '00000000-0000-4000-8000-000000029113'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000029212',
      'resale',
      false,
      null,
      pg_catalog.now(),
      pg_catalog.now() + interval '1 hour'
    )
  $$,
  'resale handoff retains existing seller routing'
);

select ok(
  (
    select stage.phase = 'sales'::public.pipeline_phase
      and stage.system_kind is distinct from 'disqualified'::public.stage_system_kind
      and contact.handoff_alert_at is not null
      and not exists (
        select 1
        from public.tasks as task
        where task.contact_id = contact.id
          and task.title = 'Revisar contato desqualificado'
      )
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000029113'
  ),
  'resale remains in the first sales stage with an alert and no review task'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000029001',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  public.has_permission('contacts.reassign'),
  false,
  'seller does not have contacts.reassign'
);

select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-4000-8000-000000029110',
      (select id from public.pipeline_stages where system_kind = 'disqualified')
    )
  $$,
  'seller can manually move a contact into Desqualificado'
);

select ok(
  (
    select stage.system_kind = 'disqualified'::public.stage_system_kind
      and not conversation.ai_paused
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    join public.conversations as conversation
      on conversation.contact_id = contact.id
    where contact.id = '00000000-0000-4000-8000-000000029110'
  ),
  'manual move into Desqualificado leaves the conversation unpaused'
);

select ok(
  (
    select contact.assignee_kind = 'user'::public.assignee_kind
      and contact.assignee_user_id = '00000000-0000-4000-8000-000000029001'
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000029110'
  ),
  'manual disqualification preserves a user assignment'
);

select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-4000-8000-000000029114',
      (select id from public.pipeline_stages where system_kind = 'disqualified')
    )
  $$,
  'seller can disqualify an AI-assigned contact without contacts.reassign'
);

select ok(
  (
    select contact.assignee_kind = 'user'::public.assignee_kind
      and contact.assignee_user_id = '00000000-0000-4000-8000-000000029001'
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000029114'
  ),
  'seller becomes the assignee when disqualifying an AI-assigned contact'
);

select throws_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-4000-8000-000000029110',
      (select id from public.pipeline_stages where system_kind = 'visit_scheduled')
    )
  $$,
  '22023',
  'Disqualified contacts cannot schedule visits',
  'disqualified contacts cannot enter the visit stage and enqueue reminders'
);

reset role;
select set_config(
  'request.jwt.claims',
  json_build_object('role', 'service_role')::text,
  true
);

select is(
  private.move_contact_to_qualified('00000000-0000-4000-8000-000000029110'),
  false,
  'AI qualification does not promote a disqualified contact'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000029110'
  ),
  'disqualified'::public.stage_system_kind,
  'the contact remains in Desqualificado after AI qualification'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000029001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-4000-8000-000000029110',
      (select id from public.pipeline_stages where system_kind = 'negotiating')
    )
  $$,
  'seller can manually move Desqualificado to Em negociação'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000029110'
  ),
  'negotiating'::public.stage_system_kind,
  'manual move to Em negociação updates the stage'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000029002',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.move_contact_stage(
      '00000000-0000-4000-8000-000000029111',
      (select id from public.pipeline_stages where system_kind = 'disqualified')
    )
  $$,
  'admin can manually move a contact into Desqualificado'
);

select ok(
  (
    select contact.assignee_kind = 'user'::public.assignee_kind
      and contact.assignee_user_id = '00000000-0000-4000-8000-000000029002'
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000029111'
  ),
  'admin becomes the assignee when disqualifying an AI-assigned contact'
);

select lives_ok(
  $$
    select public.mark_lost(
      '00000000-0000-4000-8000-000000029111',
      (select id from public.lost_reasons where system_kind = 'other')
    )
  $$,
  'admin can manually move Desqualificado to Perdido'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000029111'
  ),
  'lost'::public.stage_system_kind,
  'mark_lost moves the manually disqualified contact to Perdido'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('app.demo_seed', 'on', true);

insert into public.products (id, brand, model)
values (
  '00000000-0000-4000-8000-000000029301',
  'Zenthor',
  'Disqualified Test Model'
);

insert into public.product_variants (id, product_id, color, quantity)
values (
  '00000000-0000-4000-8000-000000029302',
  '00000000-0000-4000-8000-000000029301',
  'Teste',
  1
);

insert into public.contacts (
  id,
  stage_id,
  assignee_kind,
  assignee_user_id,
  last_outbound_at,
  lost_reason_id,
  lost_at,
  recovery_date,
  lost_variant_id,
  lost_back_in_stock_alert
)
values (
  '00000000-0000-4000-8000-000000029112',
  (select id from public.pipeline_stages where system_kind = 'disqualified'),
  'user',
  '00000000-0000-4000-8000-000000029001',
  '2030-01-01 15:00:00+00',
  (
    select id
    from public.lost_reasons
    where recovery_delay_days is not null
    order by position, id
    limit 1
  ),
  '2030-01-01 15:00:00+00',
  '2030-01-02',
  '00000000-0000-4000-8000-000000029302',
  true
);

select set_config('app.demo_seed', 'off', true);

update public.app_settings
set automations_enabled = true
where id = 1;

update public.automation_messages
set enabled = true
where code in ('M7', 'M9', 'M10', 'M11');

insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at,
  duration_min,
  status
)
values (
  '00000000-0000-4000-8000-000000029212',
  '00000000-0000-4000-8000-000000029112',
  '00000000-0000-4000-8000-000000029001',
  '2030-01-01 15:00:00+00',
  60,
  'attended'
);

select public.process_follow_ups('2030-01-02 15:00:00+00');

select is(
  (
    select count(*)::integer
    from public.cadence_runs
    where contact_id = '00000000-0000-4000-8000-000000029112'
  ),
  0,
  'M9 does not start a cadence for a disqualified contact'
);

select is(
  (
    select count(*)::integer
    from public.tasks
    where contact_id = '00000000-0000-4000-8000-000000029112'
      and origin = 'post_visit'::public.task_origin
  ),
  0,
  'disqualified contacts receive no M7 post-visit task'
);

insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at,
  duration_min,
  status
)
values (
  '00000000-0000-4000-8000-000000029213',
  '00000000-0000-4000-8000-000000029112',
  '00000000-0000-4000-8000-000000029001',
  pg_catalog.now() - interval '1 day',
  60,
  'scheduled'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000029001',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  public.mark_visit_no_show(
    '00000000-0000-4000-8000-000000029213'
  ),
  null::uuid,
  'M8 no-show handling does not create a task for a disqualified contact'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  (
    select count(*)::integer
    from public.tasks
    where contact_id = '00000000-0000-4000-8000-000000029112'
      and origin = 'no_show'::public.task_origin
  ),
  0,
  'disqualified contacts receive no M8 no-show task'
);

select public.process_recovery('2030-01-02 15:00:00+00');

select is(
  (
    select count(*)::integer
    from public.tasks
    where contact_id = '00000000-0000-4000-8000-000000029112'
      and origin = 'recovery'::public.task_origin
  ),
  0,
  'disqualified contacts receive no M10 recovery task'
);

select is(
  public.process_back_in_stock(
    '00000000-0000-4000-8000-000000029302',
    '00000000-0000-4000-8000-000000029303'
  )->>'tasks_created',
  '0',
  'M11 back-in-stock handling does not process a disqualified contact'
);

select is(
  (
    select count(*)::integer
    from public.tasks
    where contact_id = '00000000-0000-4000-8000-000000029112'
      and origin = 'back_in_stock'::public.task_origin
  ),
  0,
  'disqualified contacts receive no M11 back-in-stock task'
);

update public.contacts
set handoff_alert_at = pg_catalog.now() - interval '1 minute'
where id = '00000000-0000-4000-8000-000000029101';

select lives_ok(
  $$select public.process_handoff_alerts(pg_catalog.now())$$,
  'handoff alert processing accepts a disqualified contact'
);

select is(
  (
    select handoff_alert_at
    from public.contacts
    where id = '00000000-0000-4000-8000-000000029101'
  ),
  null::timestamptz,
  'handoff alert processing clears the disqualified contact alert'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where contact_id = '00000000-0000-4000-8000-000000029101'
      and type = 'handoff_no_reply'::public.notification_type
  ),
  0,
  'disqualified contacts receive no handoff no-reply alert'
);

insert into public.contacts (
  id,
  name,
  stage_id,
  assignee_kind,
  assignee_user_id,
  opt_out,
  status,
  is_demo,
  handoff_at,
  handoff_alert_at
)
values (
  '00000000-0000-4000-8000-000000029199',
  'Custom handoff recipient test',
  (select id from public.pipeline_stages where system_kind = 'new_lead'),
  'user',
  '00000000-0000-4000-8000-000000029001',
  false,
  'lead',
  false,
  pg_catalog.now() - interval '10 minutes',
  pg_catalog.now() - interval '1 minute'
);

select lives_ok(
  $$select public.process_handoff_alerts(pg_catalog.now())$$,
  'handoff alerts process contacts for custom permission roles'
);
select is(
  (
    select count(*)::integer
    from public.notifications
    where contact_id = '00000000-0000-4000-8000-000000029199'
      and type = 'handoff_no_reply'::public.notification_type
      and user_id = '00000000-0000-4000-8000-000000029001'
  ),
  1,
  'handoff alerts go to the active assigned seller without contacts.reassign'
);
select is(
  (
    select count(*)::integer
    from public.notifications
    where contact_id = '00000000-0000-4000-8000-000000029199'
      and type = 'handoff_no_reply'::public.notification_type
      and user_id = '00000000-0000-4000-8000-000000029003'
  ),
  1,
  'handoff alerts go to active custom roles with contacts.reassign'
);
select is(
  (
    select count(*)::integer
    from public.notifications
    where contact_id = '00000000-0000-4000-8000-000000029199'
      and type = 'handoff_no_reply'::public.notification_type
      and user_id = '00000000-0000-4000-8000-000000029004'
  ),
  0,
  'handoff alerts exclude active custom roles without contacts.reassign'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-4000-8000-000000029001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.mark_lost(
      '00000000-0000-4000-8000-000000029112',
      (select id from public.lost_reasons where system_kind = 'other')
    )
  $$,
  'seller can manually move a disqualified contact to Perdido'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000029112'
  ),
  'lost'::public.stage_system_kind,
  'seller final review changes the contact to Perdido'
);

select * from finish();
rollback;
