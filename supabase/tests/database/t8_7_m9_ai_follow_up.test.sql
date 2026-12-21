begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000008601',
    'm9-ai-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"M9 Test Admin"}'
  ),
  (
    '00000000-0000-0000-0000-000000008602',
    'm9-ai-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"M9 Test Seller"}'
  );

select is(
  (select ai_written from public.automation_messages
   where code = 'M9'::public.automation_code),
  false,
  'M9 AI writing defaults to disabled'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008601","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.set_automation_ai_written('M9', true)
  $$,
  'admin can enable AI-written M9 follow-ups'
);

select is(
  (select updated_by from public.automation_messages
   where code = 'M9'::public.automation_code),
  '00000000-0000-0000-0000-000000008601'::uuid,
  'the M9 AI-writing update records its actor'
);

select throws_ok(
  $$
    select public.set_automation_ai_written('M7', true)
  $$,
  '22023',
  'Only M9 AI writing can be updated',
  'the AI-writing setter rejects codes other than M9'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008602","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.set_automation_ai_written('M9', true)
  $$,
  '42501',
  'Permission denied to edit automation messages',
  'seller cannot change AI-written M9 follow-ups'
);

reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

update public.automation_messages
set enabled = true,
    ai_written = true,
    template = 'Follow-up test {name}',
    timing = '{"days":[1,3,7]}'::jsonb
where code = 'M9'::public.automation_code;

update public.automation_messages
set enabled = false
where code = 'M7'::public.automation_code;

update public.app_settings
set automations_enabled = true
where id = 1;

insert into public.contacts (
  id,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  last_outbound_at
)
values
  (
    '00000000-0000-0000-0000-000000008611',
    '+15550008611',
    (select id from public.pipeline_stages
     where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000008602',
    '2030-01-01 15:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000008612',
    '+15550008612',
    (select id from public.pipeline_stages
     where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000008602',
    null
  ),
  (
    '00000000-0000-0000-0000-000000008613',
    '+15550008613',
    (select id from public.pipeline_stages
     where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000008602',
    null
  );

update public.automation_messages
set ai_written = false
where code = 'M9'::public.automation_code;

select public.process_follow_ups('2030-01-02 15:00:00+00');

select is(
  (select count(*)::integer
   from public.jobs as job
   join public.tasks as task
     on task.id::text = job.payload ->> 'taskId'
   where job.type = 'ai.follow_up_draft'
     and task.contact_id = '00000000-0000-0000-0000-000000008611'),
  0,
  'M9 with AI writing disabled enqueues no draft job'
);

update public.automation_messages
set ai_written = true
where code = 'M9'::public.automation_code;

update public.contacts
set last_outbound_at = '2030-01-01 15:00:00+00'
where id in (
  '00000000-0000-0000-0000-000000008612',
  '00000000-0000-0000-0000-000000008613'
);

insert into public.cadence_runs (
  id,
  contact_id,
  anchor_at,
  total_steps,
  last_step
)
values (
  '00000000-0000-0000-0000-000000008623',
  '00000000-0000-0000-0000-000000008613',
  '2030-01-01 15:00:00+00',
  3,
  0
);

insert into public.tasks (
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  suggested_message,
  origin,
  cadence_run_id,
  dedupe_key
)
values (
  'Follow-up 1 de 3',
  'whatsapp',
  '00000000-0000-0000-0000-000000008613',
  '00000000-0000-0000-0000-000000008602',
  '2030-01-02 15:00:00+00',
  'Follow-up test {name}',
  'cadence',
  '00000000-0000-0000-0000-000000008623',
  'cadence:00000000-0000-0000-0000-000000008623:1'
);

select public.process_follow_ups('2030-01-02 15:00:00+00');

select is(
  (select count(*)::integer
   from public.jobs as job
   join public.tasks as task
     on task.id::text = job.payload ->> 'taskId'
   where job.type = 'ai.follow_up_draft'
     and task.contact_id = '00000000-0000-0000-0000-000000008612'),
  1,
  'an AI-written M9 task enqueues exactly one draft job'
);

select public.process_follow_ups('2030-01-02 15:00:00+00');

select is(
  (select count(*)::integer
   from public.jobs as job
   join public.tasks as task
     on task.id::text = job.payload ->> 'taskId'
   where job.type = 'ai.follow_up_draft'
     and task.contact_id = '00000000-0000-0000-0000-000000008612'),
  1,
  'rerunning M9 does not duplicate the draft job'
);

select is(
  (select count(*)::integer
   from public.jobs as job
   where job.type = 'ai.follow_up_draft'
     and job.payload ->> 'taskId' = (
       select task.id::text
       from public.tasks as task
       where task.contact_id = '00000000-0000-0000-0000-000000008613'
         and task.dedupe_key =
           'cadence:00000000-0000-0000-0000-000000008623:1'
     )),
  0,
  'an existing cadence task does not enqueue a draft job'
);

select * from finish();
rollback;
