begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000007101',
    't7-follow-ups-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"T7 Follow-ups Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000007102',
    't7-follow-ups-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T7 Follow-ups Manager"}'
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
    '00000000-0000-0000-0000-000000007111',
    'T7 M7 Yesterday',
    '+5511987657111',
    (select id from public.pipeline_stages where system_kind = 'attended'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007112',
    'T7 M7 Won',
    '+5511987657112',
    (select id from public.pipeline_stages where system_kind = 'won'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007113',
    'T7 M7 Old',
    '+5511987657113',
    (select id from public.pipeline_stages where system_kind = 'attended'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007114',
    'T7 Cadence Day One',
    '+5511987657114',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007115',
    'T7 Cadence Catch Up',
    '+5511987657115',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007116',
    'T7 Cadence Reply',
    '+5511987657116',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007117',
    'T7 Cadence Pause',
    '+5511987657117',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007118',
    'T7 Cadence Visit',
    '+5511987657118',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007119',
    'T7 Cadence Auto Lost',
    '+5511987657119',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007120',
    'T7 M7 Opt Out',
    '+5511987657120',
    (select id from public.pipeline_stages where system_kind = 'attended'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007125',
    'T7 M7 Paused',
    '+5511987657125',
    (select id from public.pipeline_stages where system_kind = 'attended'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007126',
    'T7 Cadence Disabled',
    '+5511987657126',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007127',
    'T7 Cadence Missing Reason',
    '+5511987657127',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007129',
    'T7 M7 Unassigned',
    '+5511987657129',
    (select id from public.pipeline_stages where system_kind = 'attended'),
    'none',
    null
  ),
  (
    '00000000-0000-0000-0000-000000007128',
    'T7 Cadence External Lost',
    '+5511987657128',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007130',
    'T7 M7 Lost',
    '+5511987657130',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  ),
  (
    '00000000-0000-0000-0000-000000007133',
    'T7 Cadence Stale',
    '+5511987657133',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000007101'
  );

update public.contacts set opt_out = true
where id = '00000000-0000-0000-0000-000000007120';

update public.contacts set automations_paused = true
where id = '00000000-0000-0000-0000-000000007125';

insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at,
  duration_min,
  status
)
values
  (
    '00000000-0000-0000-0000-000000007121',
    '00000000-0000-0000-0000-000000007111',
    '00000000-0000-0000-0000-000000007101',
    '2030-01-09 15:00:00+00',
    60,
    'attended'
  ),
  (
    '00000000-0000-0000-0000-000000007122',
    '00000000-0000-0000-0000-000000007112',
    '00000000-0000-0000-0000-000000007101',
    '2030-01-09 15:00:00+00',
    60,
    'attended'
  ),
  (
    '00000000-0000-0000-0000-000000007123',
    '00000000-0000-0000-0000-000000007113',
    '00000000-0000-0000-0000-000000007101',
    '2030-01-05 15:00:00+00',
    60,
    'attended'
  ),
  (
    '00000000-0000-0000-0000-000000007128',
    '00000000-0000-0000-0000-000000007120',
    '00000000-0000-0000-0000-000000007101',
    '2030-01-09 15:00:00+00',
    60,
    'attended'
  ),
  (
    '00000000-0000-0000-0000-000000007129',
    '00000000-0000-0000-0000-000000007125',
    '00000000-0000-0000-0000-000000007101',
    '2030-01-09 15:00:00+00',
    60,
    'attended'
  ),
  (
    '00000000-0000-0000-0000-000000007131',
    '00000000-0000-0000-0000-000000007129',
    '00000000-0000-0000-0000-000000007101',
    '2030-01-09 15:00:00+00',
    60,
    'attended'
  ),
  (
    '00000000-0000-0000-0000-000000007132',
    '00000000-0000-0000-0000-000000007130',
    '00000000-0000-0000-0000-000000007101',
    '2030-01-09 15:00:00+00',
    60,
    'attended'
  );

update public.contacts
set last_outbound_at = '2030-01-09 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007127';

select is(
  (select count(*)::integer from public.automation_messages
   where code in ('M7', 'M8', 'M9')),
  3,
  'M7, M8, and M9 are seeded'
);

select is(
  (select count(*)::integer from public.automation_messages
   where code in ('M7', 'M8', 'M9')
     and enabled
     and send_mode = 'assisted'),
  3,
  'M7, M8, and M9 are enabled assisted messages'
);

select is(
  (select send_mode::text from public.automation_messages where code = 'M9'),
  'assisted',
  'M9 is assisted'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.process_follow_ups(timestamptz)',
    'EXECUTE'
  ),
  'authenticated cannot execute process_follow_ups'
);

insert into public.tasks (
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  origin,
  dedupe_key
)
values (
  'T7 no-show suggestion',
  'whatsapp',
  '00000000-0000-0000-0000-000000007111',
  '00000000-0000-0000-0000-000000007101',
  '2030-01-10 15:00:00+00',
  'no_show',
  't7-no-show-enabled'
);

select is(
  (
    select suggested_message
    from public.tasks
    where dedupe_key = 't7-no-show-enabled'
  ),
  (
    select template
    from public.automation_messages
    where code = 'M8'
  ),
  'enabled M8 fills a no-show task suggestion'
);

update public.automation_messages set enabled = false where code = 'M8';

insert into public.tasks (
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  origin,
  dedupe_key
)
values (
  'T7 no-show disabled',
  'whatsapp',
  '00000000-0000-0000-0000-000000007111',
  '00000000-0000-0000-0000-000000007101',
  '2030-01-10 15:00:00+00',
  'no_show',
  't7-no-show-disabled'
);

select is(
  (
    select suggested_message
    from public.tasks
    where dedupe_key = 't7-no-show-disabled'
  ),
  null::text,
  'disabled M8 leaves no-show suggestions empty'
);

update public.automation_messages set enabled = true where code = 'M8';

update public.app_settings set automations_enabled = false where id = 1;

select is(
  public.process_follow_ups('2030-01-10 15:00:00+00')->>'post_visit_created',
  '0',
  'global automation switch prevents post-visit tasks'
);

select is(
  public.process_follow_ups('2030-01-10 15:00:00+00')->>'runs_started',
  '0',
  'global automation switch prevents starting cadence runs'
);

select is(
  (select count(*)::integer from public.tasks
   where dedupe_key = 'post_visit:00000000-0000-0000-0000-000000007121'),
  0,
  'global automation switch leaves attended visits untouched'
);

update public.app_settings set automations_enabled = true where id = 1;

select is(
  public.process_follow_ups('2030-01-10 15:00:00+00')->>'post_visit_created',
  '1',
  'M7 creates a task only for the eligible attended visit'
);

select is(
  (select title from public.tasks
   where dedupe_key = 'post_visit:00000000-0000-0000-0000-000000007121'),
  'Retornar para quem visitou ontem',
  'M7 uses the specified task title'
);

select is(
  (select type::text from public.tasks
   where dedupe_key = 'post_visit:00000000-0000-0000-0000-000000007121'),
  'whatsapp',
  'M7 creates a WhatsApp task'
);

select is(
  (select priority::text from public.tasks
   where dedupe_key = 'post_visit:00000000-0000-0000-0000-000000007121'),
  'normal',
  'M7 creates a normal-priority task'
);

select is(
  (select assignee_id from public.tasks
   where dedupe_key = 'post_visit:00000000-0000-0000-0000-000000007121'),
  '00000000-0000-0000-0000-000000007101'::uuid,
  'M7 assigns the task to the contact owner'
);

select is(
  (select origin::text from public.tasks
   where dedupe_key = 'post_visit:00000000-0000-0000-0000-000000007121'),
  'post_visit',
  'M7 sets the post-visit origin'
);

select is(
  (select visit_id from public.tasks
   where dedupe_key = 'post_visit:00000000-0000-0000-0000-000000007121'),
  '00000000-0000-0000-0000-000000007121'::uuid,
  'M7 links the attended visit'
);

select is(
  (select suggested_message from public.tasks
   where dedupe_key = 'post_visit:00000000-0000-0000-0000-000000007121'),
  (select template from public.automation_messages where code = 'M7'),
  'M7 copies the raw suggested template'
);

select is(
  (select due_at from public.tasks
   where dedupe_key = 'post_visit:00000000-0000-0000-0000-000000007121'),
  '2030-01-10 13:00:00+00'::timestamptz,
  'M7 uses the configured local time'
);

select is(
  public.process_follow_ups('2030-01-10 15:00:00+00')->>'post_visit_created',
  '0',
  'M7 task creation is idempotent'
);

select is(
  (select count(*)::integer from public.tasks
   where origin = 'post_visit'
     and contact_id in (
       '00000000-0000-0000-0000-000000007112',
       '00000000-0000-0000-0000-000000007113',
       '00000000-0000-0000-0000-000000007120',
       '00000000-0000-0000-0000-000000007125',
       '00000000-0000-0000-0000-000000007129',
       '00000000-0000-0000-0000-000000007130'
     )),
  0,
  'M7 excludes won, lost, stale, opted-out, paused, and unassigned contacts'
);

update public.contacts
set automations_paused = true
where id = '00000000-0000-0000-0000-000000007111';

select is(
  (select count(*)::integer from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007111'
     and origin in ('post_visit', 'no_show')
     and status = 'open'),
  3,
  'pausing automations does not cancel post-visit or no-show tasks'
);

update public.contacts
set last_outbound_at = '2030-01-01 15:00:00+00'
where id in (
  '00000000-0000-0000-0000-000000007114',
  '00000000-0000-0000-0000-000000007115'
);

select is(
  (
    select count(*)::integer
    from public.cadence_runs
    where contact_id = '00000000-0000-0000-0000-000000007114'
  ),
  0,
  'M9 does not start before day one'
);

select is(
  public.process_follow_ups('2030-01-02 14:00:00+00')->>'runs_started',
  '0',
  'M9 does not start before a full day has elapsed'
);

select is(
  public.process_follow_ups('2030-01-02 15:00:00+00')->>'steps_created',
  '2',
  'M9 starts eligible runs and creates their first steps on day one'
);

select is(
  (select title from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007114'
     and origin = 'cadence'),
  'Follow-up 1 de 3',
  'M9 step one uses the expected title'
);

select is(
  (select due_at from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007114'
     and origin = 'cadence'),
  '2030-01-02 15:00:00+00'::timestamptz,
  'M9 schedules step one at the configured anchor offset'
);

select is(
  (select type::text from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007114'
     and origin = 'cadence'),
  'whatsapp',
  'M9 creates a WhatsApp task'
);

select is(
  (select priority::text from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007114'
     and origin = 'cadence'),
  'normal',
  'M9 marks a non-final step normal priority'
);

select ok(
  (select cadence_run_id is not null from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007114'
     and origin = 'cadence'),
  'M9 links the task to its cadence run'
);

select is(
  (select suggested_message from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007114'
     and origin = 'cadence'),
  (select template from public.automation_messages where code = 'M9'),
  'M9 copies the raw suggested template'
);

select is(
  (select count(*)::integer from public.activities
   where contact_id = '00000000-0000-0000-0000-000000007114'
     and type = 'cadence_started'),
  1,
  'M9 records a cadence_started activity'
);

update public.contacts
set last_inbound_at = '2030-01-02 16:00:00+00'
where id = '00000000-0000-0000-0000-000000007114';

select is(
  (select status::text from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007114'),
  'stopped',
  'reply stops the active cadence run'
);

select is(
  (select stop_reason from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007114'),
  'reply',
  'reply records its stop reason'
);

select is(
  (select status::text from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007114'
     and origin = 'cadence'),
  'cancelled',
  'reply cancels the open cadence task'
);

select is(
  (select payload->>'reason' from public.activities
   where contact_id = '00000000-0000-0000-0000-000000007114'
     and type = 'cadence_stopped'
   order by created_at desc
   limit 1),
  'reply',
  'reply activity includes its stop reason'
);

select is(
  public.process_follow_ups('2030-01-08 15:00:00+00')->>'steps_created',
  '1',
  'M9 catch-up creates only the latest due step'
);

select is(
  (select title from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007115'
     and origin = 'cadence'
     and status = 'open'),
  'Follow-up 3 de 3 sem resposta',
  'M9 catch-up creates the final step'
);

select is(
  (select priority::text from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007115'
     and origin = 'cadence'
     and status = 'open'),
  'high',
  'M9 marks the final step high priority'
);

select is(
  (select count(*)::integer from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007115'
     and origin = 'cadence'
     and status = 'cancelled'),
  1,
  'M9 catch-up cancels the superseded step one task'
);

select is(
  public.process_follow_ups('2030-01-08 15:00:00+00')->>'steps_created',
  '0',
  'M9 step creation is idempotent'
);

update public.contacts
set last_inbound_at = '2030-01-09 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007115';

update public.contacts
set last_outbound_at = '2030-01-01 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007117';

update public.contacts
set last_outbound_at = '2030-01-01 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007118';

update public.contacts
set last_outbound_at = '2030-01-01 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007116';

select public.process_follow_ups('2030-01-02 15:00:00+00');

update public.contacts
set opt_out = true
where id = '00000000-0000-0000-0000-000000007116';

select is(
  (select status::text from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007116'),
  'stopped',
  'opting out stops the active cadence run'
);

select is(
  (select stop_reason from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007116'),
  'opt_out',
  'opt-out records its stop reason'
);

select is(
  (select status::text from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007116'
     and origin = 'cadence'),
  'cancelled',
  'opt-out cancels the open cadence task'
);

update public.contacts
set automations_paused = true
where id = '00000000-0000-0000-0000-000000007117';

select is(
  (select status::text from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007117'),
  'stopped',
  'pausing automations stops the active cadence run'
);

select is(
  (select stop_reason from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007117'),
  'paused',
  'pausing records its stop reason'
);

select is(
  (select status::text from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007117'
     and origin = 'cadence'),
  'cancelled',
  'pausing cancels the open cadence task'
);

update public.contacts
set last_outbound_at = '2030-01-01 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007118';

select public.process_follow_ups('2030-01-02 15:00:00+00');

insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at,
  duration_min,
  status
)
values (
  '00000000-0000-0000-0000-000000007124',
  '00000000-0000-0000-0000-000000007118',
  '00000000-0000-0000-0000-000000007101',
  '2030-01-03 15:00:00+00',
  60,
  'scheduled'
);

select public.process_follow_ups('2030-01-03 15:00:00+00');

select is(
  (select status::text from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007118'),
  'stopped',
  'a scheduled visit stops an active cadence run'
);

select is(
  (select stop_reason from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007118'),
  'ineligible',
  'scheduled visit stops with ineligible reason'
);

select is(
  (select status::text from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007118'
     and origin = 'cadence'),
  'cancelled',
  'scheduled visit cancels the open cadence task'
);

update public.contacts
set last_outbound_at = '2030-01-01 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007119';

update public.contacts
set last_outbound_at = '2029-12-01 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007133';

select public.process_follow_ups('2030-01-02 15:00:00+00');

select is(
  (select count(*)::integer from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007119'),
  1,
  'cadence starts on day two'
);

select is(
  (select last_step_at from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007119'),
  '2030-01-02 15:00:00+00'::timestamptz,
  'last_step_at records the first step task creation time'
);

select is(
  (select count(*)::integer from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007133'),
  0,
  'stale anchor does not start a cadence run'
);

select is(
  (select count(*)::integer from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007133'
     and origin = 'cadence'),
  0,
  'stale anchor does not create a cadence task'
);

select public.process_follow_ups('2030-01-02 15:00:00+00');

select is(
  (select count(*)::integer from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007133'),
  0,
  'repeated processing still does not start a stale cadence'
);

select is(
  (select count(*)::integer from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007133'
     and origin = 'cadence'),
  0,
  'repeated processing still creates no stale cadence task'
);

select public.process_follow_ups('2030-01-09 15:00:00+00');

select is(
  (select last_step from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007119'),
  3::smallint,
  'day nine catch-up creates the final cadence step'
);

select is(
  (select last_step_at from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007119'),
  '2030-01-09 15:00:00+00'::timestamptz,
  'last_step_at tracks creation of the final step task'
);

select is(
  (select title from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007119'
     and origin = 'cadence'
     and status = 'open'),
  'Follow-up 3 de 3 sem resposta',
  'day nine creates the final follow-up task'
);

select is(
  public.process_follow_ups('2030-01-15 15:00:00+00')->>'lost',
  '0',
  'auto-lost does not fire at anchor plus fourteen days'
);

select is(
  (select status::text from public.contacts
   where id = '00000000-0000-0000-0000-000000007119'),
  'lead',
  'contact remains active until seven days after final-step creation'
);

select is(
  public.process_follow_ups('2030-01-16 15:00:00+00')->>'lost',
  '1',
  'auto-lost fires seven days after final-step creation'
);

select is(
  (select stage.system_kind::text
   from public.contacts as contact
   join public.pipeline_stages as stage on stage.id = contact.stage_id
   where contact.id = '00000000-0000-0000-0000-000000007119'),
  'lost',
  'auto-lost moves the contact to the lost stage'
);

select is(
  (select reason.system_kind
   from public.contacts as contact
   join public.lost_reasons as reason on reason.id = contact.lost_reason_id
   where contact.id = '00000000-0000-0000-0000-000000007119'),
  'stopped_responding',
  'auto-lost uses the stopped_responding reason'
);

select is(
  (select actor_kind::text from public.activities
   where contact_id = '00000000-0000-0000-0000-000000007119'
     and type = 'lost'
   order by created_at desc
   limit 1),
  'system',
  'auto-lost history uses the system actor'
);

select ok(
  (select actor_id is null from public.activities
   where contact_id = '00000000-0000-0000-0000-000000007119'
     and type = 'lost'
   order by created_at desc
   limit 1),
  'auto-lost history has no actor id'
);

select is(
  (select lost_comment from public.contacts
   where id = '00000000-0000-0000-0000-000000007119'),
  'Sem resposta após o último follow-up',
  'auto-lost uses the requested comment'
);

select is(
  (select count(*)::integer from public.activities
   where contact_id = '00000000-0000-0000-0000-000000007119'
     and type = 'auto_lost'),
  1,
  'auto-lost records an auto_lost activity'
);

select is(
  (select (payload->>'due_at')::timestamptz
   from public.activities
   where contact_id = '00000000-0000-0000-0000-000000007119'
     and type = 'auto_lost'
   order by created_at desc
   limit 1),
  '2030-01-16 15:00:00+00'::timestamptz,
  'auto-lost activity records the final-step creation-based deadline'
);

select is(
  (select status::text from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007119'),
  'lost',
  'auto-lost marks the cadence run lost'
);

select is(
  public.process_follow_ups('2030-01-16 15:00:00+00')->>'lost',
  '0',
  'auto-lost is idempotent'
);

update public.contacts
set last_outbound_at = '2030-01-01 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007126';
update public.automation_messages set enabled = false where code = 'M9';
select public.process_follow_ups('2030-01-02 15:00:00+00');

select is(
  (select status::text from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007127'
     and anchor_at = '2030-01-09 15:00:00+00'),
  'stopped',
  'disabling M9 stops an active cadence'
);

select is(
  (select count(*)::integer from public.tasks
   where contact_id = '00000000-0000-0000-0000-000000007127'
     and cadence_run_id = (
       select id from public.cadence_runs
       where contact_id = '00000000-0000-0000-0000-000000007127'
         and anchor_at = '2030-01-09 15:00:00+00'
     )
     and origin = 'cadence'
     and title = 'Follow-up 2 de 3'
     and status = 'cancelled'),
  1,
  'disabling M9 cancels the open cadence task'
);

select is(
  (select count(*)::integer from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007126'),
  0,
  'disabled M9 does not start a cadence'
);

update public.automation_messages set enabled = true where code = 'M9';
update public.contacts
set last_inbound_at = '2030-01-10 16:00:00+00'
where id = '00000000-0000-0000-0000-000000007127';
update public.contacts
set last_outbound_at = '2030-01-02 15:00:00+00',
    last_inbound_at = null
where id = '00000000-0000-0000-0000-000000007127';
select public.process_follow_ups('2030-01-03 15:00:00+00');
select public.process_follow_ups('2030-01-09 15:00:00+00');
alter table public.lost_reasons
disable trigger lost_reasons_guard_system_fields;
update public.lost_reasons
set active = false
where system_kind = 'stopped_responding';
alter table public.lost_reasons
enable trigger lost_reasons_guard_system_fields;
select public.process_follow_ups('2030-01-16 15:00:00+00');

select is(
  (select status::text from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007127'
     and anchor_at = '2030-01-02 15:00:00+00'),
  'stopped',
  'missing active lost reason stops the cadence'
);

select is(
  (select stop_reason from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007127'
     and anchor_at = '2030-01-02 15:00:00+00'),
  'no_lost_reason',
  'missing active lost reason is recorded'
);

select is(
  (select stage.system_kind::text
   from public.contacts as contact
   join public.pipeline_stages as stage on stage.id = contact.stage_id
   where contact.id = '00000000-0000-0000-0000-000000007127'),
  'negotiating',
  'missing active lost reason does not lose the contact'
);

update public.contacts
set last_outbound_at = '2030-01-01 15:00:00+00'
where id = '00000000-0000-0000-0000-000000007128';
select public.process_follow_ups('2030-01-02 15:00:00+00');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000007102","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.mark_lost(
      '00000000-0000-0000-0000-000000007128',
      (select id from public.lost_reasons where system_kind = 'other')
    )
  $$,
  'mark_lost remains available for a separate active cadence'
);

reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select public.process_follow_ups('2030-01-03 15:00:00+00');

select is(
  (select status::text from public.cadence_runs
   where contact_id = '00000000-0000-0000-0000-000000007128'),
  'completed',
  'a cadence completes when its contact is lost by another path'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000007101","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M9',
      true,
      'Follow-up {name}',
      '{"days":[1,3,7]}'
    )
  $$,
  '42501',
  'Permission denied to edit automation messages',
  'seller cannot update M9'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M7',
      true,
      'Pós-visita {name}',
      '{"days_after":1,"at":"10:00"}'
    )
  $$,
  '42501',
  'Permission denied to edit automation messages',
  'seller cannot update M7'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M8',
      true,
      'Não veio {name}',
      '{}'
    )
  $$,
  '42501',
  'Permission denied to edit automation messages',
  'seller cannot update M8'
);

select throws_ok(
  $$
    select public.update_follow_up_settings(14)
  $$,
  '42501',
  'Permission denied to edit follow-up settings',
  'seller cannot update follow-up settings'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000007102","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M9',
      true,
      'Follow-up {name}',
      '{"days":[1,1]}'
    )
  $$,
  '22023',
  'Invalid M9 timing',
  'M9 rejects non-increasing days'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M7',
      true,
      'Pós-visita {name}',
      '{"days_after":2,"at":"10:00"}'
    )
  $$,
  '22023',
  'Invalid M7 timing',
  'M7 requires exactly one day after the visit'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M8',
      true,
      'Não veio {name}',
      '{"at":"10:00"}'
    )
  $$,
  '22023',
  'Invalid M8 timing',
  'M8 rejects timing fields'
);

select throws_ok(
  $$
    select public.update_follow_up_settings(0)
  $$,
  '22023',
  'auto_lost_days must be between 1 and 60',
  'auto-lost delay is restricted to 1 through 60 days'
);

select throws_ok(
  $$
    select public.update_follow_up_settings(61)
  $$,
  '22023',
  'auto_lost_days must be between 1 and 60',
  'auto-lost delay cannot exceed 60 days'
);

select lives_ok(
  $$
    select public.update_follow_up_settings(60)
  $$,
  'manager can set the auto-lost delay to 60 days'
);

select is(
  (select auto_lost_days from public.app_settings where id = 1),
  60,
  'follow-up settings update auto_lost_days'
);

select * from finish();
rollback;
