begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('app.demo_seed', 'off', true);

select is(
  public.current_deployment_environment(),
  'local',
  'seed.sql marks the local environment'
);

delete from public.deployment_environment where id = 1;
select is(
  public.current_deployment_environment(),
  'production',
  'a missing environment marker fails closed to production'
);
insert into public.deployment_environment (id, name)
values (1, 'local');

select lives_ok(
  $$update public.deployment_environment set name = 'staging' where id = 1$$,
  'local can be changed to staging'
);
select lives_ok(
  $$update public.deployment_environment set name = 'local' where id = 1$$,
  'staging can be changed back to local'
);

savepoint production_marker_immutability;
update public.deployment_environment set name = 'production' where id = 1;
select is(
  public.current_deployment_environment(),
  'production',
  'the production environment marker is active'
);
select throws_ok(
  $$update public.deployment_environment set name = 'local' where id = 1$$,
  'P0001',
  'production_environment_is_immutable',
  'production marker cannot be changed'
);
select throws_ok(
  $$delete from public.deployment_environment where id = 1$$,
  'P0001',
  'production_environment_is_immutable',
  'production marker cannot be deleted'
);
rollback to savepoint production_marker_immutability;

select ok(
  pg_catalog.has_table_privilege('authenticated', 'public.deployment_environment', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.deployment_environment', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.deployment_environment', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.deployment_environment', 'DELETE')
  and not pg_catalog.has_table_privilege('anon', 'public.deployment_environment', 'INSERT')
  and (
    select relrowsecurity
    from pg_catalog.pg_class
    where oid = 'public.deployment_environment'::regclass
  ),
  'environment marker has active-user read-only RLS'
);

select ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'public.seed_demo_data(timestamptz)',
    'execute'
  )
  and pg_catalog.has_function_privilege(
    'service_role',
    'public.seed_demo_data(timestamptz)',
    'execute'
  ),
  'seed is executable only by service_role'
);

select throws_ok(
  $$select public.seed_demo_data('2030-01-15 15:00:00+00'::timestamptz)$$,
  'P0001',
  'demo_seed_staging_only',
  'seed refuses to run in local'
);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000009901',
    'demo-seed-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"DEMO Seed Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000009902',
    'demo-seed-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"DEMO Seed Admin"}'
  );

insert into public.products (
  id,
  brand,
  model,
  version,
  price,
  active,
  position
)
values (
  '00000000-0000-0000-0000-000000009911',
  'DEMO',
  'Modelo de teste',
  'Versão',
  8000,
  true,
  0
);

insert into public.product_variants (
  id,
  product_id,
  color,
  quantity
)
values (
  '00000000-0000-0000-0000-000000009912',
  '00000000-0000-0000-0000-000000009911',
  'Azul',
  9
);

create temporary table demo_stock_before (quantity integer);
insert into pg_temp.demo_stock_before
select quantity
from public.product_variants
where id = '00000000-0000-0000-0000-000000009912';

insert into public.contacts (
  id,
  name,
  phone_e164,
  assignee_kind,
  assignee_user_id,
  is_demo
)
values
  (
    '00000000-0000-0000-0000-000000009921',
    'Contato não demo',
    '+5562900000991',
    'user',
    '00000000-0000-0000-0000-000000009901',
    false
  );
insert into public.conversations (
  id,
  channel_id,
  contact_id
)
values (
  '00000000-0000-0000-0000-000000009922',
  (select id from public.channels order by created_at, id limit 1),
  '00000000-0000-0000-0000-000000009921'
);

select set_config('app.demo_seed', 'off', true);
select set_config(
  'request.jwt.claims',
  '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000009901"}',
  true
);
set local role authenticated;
select throws_ok(
  $$update public.contacts set is_demo = true
    where id = '00000000-0000-0000-0000-000000009921'$$,
  'P0001',
  'demo_flag_immutable',
  'seller cannot change a contact demo flag'
);
select throws_ok(
  $$insert into public.contacts (id, name, phone_e164, is_demo)
    values (
      '00000000-0000-0000-0000-000000009940',
      'Seller demo insert',
      '+5562900000997',
      true
    )$$,
  'P0001',
  'demo_flag_immutable',
  'seller cannot create a demo contact'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select set_config('app.demo_seed', 'on', true);
insert into public.contacts (id, name, phone_e164, is_demo)
values (
  '00000000-0000-0000-0000-000000009923',
  'Contato de demonstração local',
  '+5562900000992',
  true
);
select is(
  (
    select is_demo
    from public.contacts
    where id = '00000000-0000-0000-0000-000000009923'
  ),
  true,
  'local accepts demo contacts'
);
delete from public.contacts
where id = '00000000-0000-0000-0000-000000009923';
select set_config('app.demo_seed', 'off', true);
insert into public.contacts (id, name, phone_e164, is_demo)
values (
  '00000000-0000-0000-0000-000000009938',
  'Contato de demonstração local update',
  '+5562900000995',
  false
);
select set_config('app.demo_seed', 'on', true);
update public.contacts
set is_demo = true
where id = '00000000-0000-0000-0000-000000009938';
delete from public.contacts
where id = '00000000-0000-0000-0000-000000009938';
select set_config('app.demo_seed', 'off', true);

update public.deployment_environment
set name = 'staging'
where id = 1;
select set_config('app.demo_seed', 'on', true);
insert into public.contacts (id, name, phone_e164, is_demo)
values (
  '00000000-0000-0000-0000-000000009924',
  'Contato de demonstração staging',
  '+5562900000993',
  true
);
select is(
  (
    select is_demo
    from public.contacts
    where id = '00000000-0000-0000-0000-000000009924'
  ),
  true,
  'staging accepts demo contacts'
);
delete from public.contacts
where id = '00000000-0000-0000-0000-000000009924';
insert into public.contacts (id, name, phone_e164, is_demo)
values (
  '00000000-0000-0000-0000-000000009939',
  'Contato de demonstração staging update',
  '+5562900000996',
  false
);
update public.contacts
set is_demo = true
where id = '00000000-0000-0000-0000-000000009939';
delete from public.contacts
where id = '00000000-0000-0000-0000-000000009939';
select set_config('app.demo_seed', 'off', true);

savepoint production_seed_refusal;
update public.deployment_environment
set name = 'production'
where id = 1;
select throws_ok(
  $$select public.seed_demo_data('2030-01-15 15:00:00+00'::timestamptz)$$,
  'P0001',
  'demo_seed_staging_only',
  'seed refuses to run in production'
);
rollback to savepoint production_seed_refusal;

update public.deployment_environment
set name = 'staging'
where id = 1;
insert into public.pipeline_stages (id, name, phase, position)
select
  '00000000-0000-0000-0000-000000009941',
  'Etapa personalizada demo',
  'presales',
  coalesce(pg_catalog.max(stage.position), 0) + 1
from public.pipeline_stages as stage;

create temporary table demo_jobs_before (count bigint not null);
insert into pg_temp.demo_jobs_before
select pg_catalog.count(*) from public.jobs;

create temporary table demo_seed_result (counts jsonb);
insert into pg_temp.demo_seed_result
select public.seed_demo_data('2030-01-15 15:00:00+00'::timestamptz);
select diag('seed counts: ' || counts::text)
from pg_temp.demo_seed_result;
select ok(
  exists (
    select 1
    from public.contacts as contact
    where contact.is_demo
      and contact.stage_id = '00000000-0000-0000-0000-000000009941'
  ),
  'seed populates custom pipeline stages with demo contacts'
);

create temporary table demo_rpc_probe as
select
  visit.id as visit_id,
  contact.id as contact_id,
  (
    select stage.id
    from public.pipeline_stages as stage
    where stage.active
      and stage.id is distinct from contact.stage_id
      and stage.system_kind is distinct from 'won'::public.stage_system_kind
      and stage.system_kind is distinct from 'lost'::public.stage_system_kind
    order by stage.position
    limit 1
  ) as target_stage_id
from public.visits as visit
join public.contacts as contact
  on contact.id = visit.contact_id
join public.pipeline_stages as current_stage
  on current_stage.id = contact.stage_id
where contact.is_demo
  and visit.is_demo
  and visit.status = 'scheduled'::public.visit_status
  and current_stage.system_kind is distinct from 'won'::public.stage_system_kind
  and current_stage.system_kind is distinct from 'lost'::public.stage_system_kind
order by visit.id
limit 1;

select set_config(
  'request.jwt.claims',
  '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000009902"}',
  true
);
set local role authenticated;
select lives_ok(
  pg_catalog.format(
    'select public.cancel_visit(%L::uuid, %L)',
    (select visit_id from pg_temp.demo_rpc_probe),
    'DEMO test cancellation'
  ),
  'admin can cancel a seeded demo visit'
);
select lives_ok(
  pg_catalog.format(
    'insert into public.tasks (title, type, contact_id, assignee_id, due_at) '
    'select %L, %L::public.task_type, contact_id, %L::uuid, pg_catalog.now() '
    'from pg_temp.demo_rpc_probe',
    'DEMO consistency task',
    'other',
    '00000000-0000-0000-0000-000000009902'
  ),
  'admin can create a task for a seeded demo contact'
);
select lives_ok(
  pg_catalog.format(
    'select public.move_contact_stage(%L::uuid, %L::uuid)',
    (select contact_id from pg_temp.demo_rpc_probe),
    (select target_stage_id from pg_temp.demo_rpc_probe)
  ),
  'admin can move a seeded demo contact'
);
select is(
  (
    select visit.is_demo
    from public.visits as visit
    join pg_temp.demo_rpc_probe as probe
      on probe.visit_id = visit.id
  ),
  true,
  'cancelled demo visit remains marked as demo'
);
select is(
  (
    select task.is_demo
    from public.tasks as task
    join pg_temp.demo_rpc_probe as probe
      on probe.contact_id = task.contact_id
    where task.title = 'DEMO consistency task'
  ),
  true,
  'task created for a demo contact inherits the demo flag'
);
select ok(
  exists (
    select 1
    from public.activities as activity
    join pg_temp.demo_rpc_probe as probe
      on probe.contact_id = activity.contact_id
    where activity.type = 'visit_cancelled'::public.activity_type
      and activity.is_demo
  ),
  'cancel_visit marks its activity as demo'
);
select ok(
  exists (
    select 1
    from public.activities as activity
    join pg_temp.demo_rpc_probe as probe
      on probe.contact_id = activity.contact_id
    where activity.type = 'stage_changed'::public.activity_type
      and activity.is_demo
  ),
  'move_contact_stage marks its activity as demo'
);
reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select is(
  (select (counts ->> 'contacts')::integer from pg_temp.demo_seed_result),
  40,
  'seed creates 40 contacts'
);
select is(
  (select (counts ->> 'conversations')::integer from pg_temp.demo_seed_result),
  40,
  'seed creates one conversation per contact'
);
select is(
  (select (counts ->> 'messages')::integer from pg_temp.demo_seed_result),
  216,
  'seed creates 3 to 8 messages per conversation'
);
select is(
  (select (counts ->> 'sales')::integer from pg_temp.demo_seed_result),
  8,
  'seed creates 8 sales when an active variant exists'
);
select is(
  (select (counts ->> 'visits')::integer from pg_temp.demo_seed_result),
  11,
  'seed creates past and upcoming visits within opening hours'
);
select is(
  (select (counts ->> 'tasks')::integer from pg_temp.demo_seed_result),
  16,
  'seed creates overdue, today, upcoming, and completed tasks'
);
select is(
  (select (counts ->> 'cadence_runs')::integer from pg_temp.demo_seed_result),
  8,
  'seed creates sample cadence runs'
);
select is(
  (select (counts ->> 'scheduled_messages')::integer from pg_temp.demo_seed_result),
  0,
  'seed does not create scheduled or outbound jobs'
);
select is(
  (select (counts ->> 'notifications')::integer from pg_temp.demo_seed_result),
  0,
  'seed does not notify real users'
);
select is(
  (select (counts ->> 'ai_turns')::integer from pg_temp.demo_seed_result),
  0,
  'seed stores usage samples without generating AI turns'
);
select is(
  (select (counts ->> 'ai_usage_events')::integer from pg_temp.demo_seed_result),
  40,
  'seed creates reply, transcription, and test usage events'
);
select is(
  (
    select pg_catalog.sum(cost_usd)
    from public.ai_usage_events
    where is_demo
  ),
  12.000000::numeric,
  'seeded AI usage totals twelve dollars'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.sales
    where is_demo
  ),
  8,
  'demo sales are present'
);
select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000009912'
  ),
  (select quantity from pg_temp.demo_stock_before),
  'demo sales do not change inventory stock'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.pipeline_stages as stage
    where not exists (
      select 1
      from public.contacts as contact
      where contact.is_demo
        and contact.stage_id = stage.id
    )
  ),
  0,
  'every pipeline stage has demo contacts'
);
select ok(
  (
    select pg_catalog.count(distinct first_response_at) > 1
    from public.contacts
    where is_demo
  ),
  'seed varies first-response times'
);
select ok(
  not exists (
    select conversation.id
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    left join public.messages as message
      on message.conversation_id = conversation.id
    where contact.is_demo
    group by conversation.id
    having pg_catalog.count(message.id) not between 3 and 8
  ),
  'each seeded conversation has 3 to 8 messages'
);
select ok(
  not exists (
    select 1
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.is_demo
      and message.direction = 'out'
      and message.status not in ('delivered', 'read')
  ),
  'seed outbound messages are historical delivered or read rows'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.contacts
    where is_demo and assignee_user_id is null
  ),
  0,
  'seed assigns contacts round-robin to active sellers and admins'
);
select is(
  (
    select pg_catalog.count(*)
    from public.jobs
  ),
  (select count from pg_temp.demo_jobs_before),
  'seed does not enqueue jobs'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.is_demo
      and message.direction = 'out'
      and message.status = 'queued'
  ),
  0,
  'seed creates no queued outbound messages'
);
select ok(
  not exists (
    select 1
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.is_demo
      and (
        not message.is_demo
        or not conversation.is_demo
      )
  ),
  'seed flags every message and conversation for demo contacts'
);
select ok(
  not exists (
    select 1
    from public.activities as activity
    join public.contacts as contact
      on contact.id = activity.contact_id
    where contact.is_demo and not activity.is_demo
    union all
    select 1
    from public.sales as sale
    join public.contacts as contact
      on contact.id = sale.contact_id
    where contact.is_demo and not sale.is_demo
    union all
    select 1
    from public.visits as visit
    join public.contacts as contact
      on contact.id = visit.contact_id
    where contact.is_demo and not visit.is_demo
    union all
    select 1
    from public.tasks as task
    join public.contacts as contact
      on contact.id = task.contact_id
    where contact.is_demo and not task.is_demo
    union all
    select 1
    from public.cadence_runs as run
    join public.contacts as contact
      on contact.id = run.contact_id
    where contact.is_demo and not run.is_demo
    union all
    select 1
    from public.ai_usage_events as event
    join public.conversations as conversation
      on conversation.id = event.conversation_id
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.is_demo and not event.is_demo
  ),
  'seed flags activities, sales, visits, tasks, cadences, and usage rows'
);

select throws_ok(
  $$select public.seed_demo_data('2030-01-15 15:00:00+00'::timestamptz)$$,
  'P0001',
  'demo_data_already_seeded',
  'seed refuses when demo data already exists'
);

select throws_ok(
  $$insert into public.conversations (id, channel_id, contact_id)
    values (
      '00000000-0000-0000-0000-000000009931',
      (select id from public.channels order by created_at, id limit 1),
      'd3000000-0000-4000-8000-000000000001'
    )$$,
  'P0001',
  'demo_flag_mismatch',
  'consistency trigger rejects a non-demo conversation for a demo contact'
);

select throws_ok(
  $$insert into public.messages (
      id, conversation_id, direction, sender_kind, type, body, status, is_demo
    )
    values (
      '00000000-0000-0000-0000-000000009932',
      'd3000000-0000-4000-9000-000000000001',
      'out', 'user', 'text', 'queued send', 'queued', true
    )$$,
  'P0001',
  'demo_contact_send_blocked',
  'database blocks queued outbound messages to demo contacts'
);

insert into public.scheduled_messages (
  id,
  contact_id,
  conversation_id,
  code,
  scheduled_for,
  is_demo
)
values (
  '00000000-0000-0000-0000-000000009933',
  'd3000000-0000-4000-8000-000000000001',
  'd3000000-0000-4000-9000-000000000001',
  'M5',
  '2030-01-16 15:00:00+00',
  true
);

insert into public.notifications (
  id,
  user_id,
  type,
  title,
  body,
  is_demo
)
values (
  '00000000-0000-0000-0000-000000009934',
  '00000000-0000-0000-0000-000000009901',
  'task_due',
  'DEMO notification',
  'DEMO notification body',
  true
);

insert into public.ai_turns (
  id,
  conversation_id,
  test_session_id,
  mode,
  input,
  output,
  model,
  is_demo
)
values (
  '00000000-0000-0000-0000-000000009935',
  'd3000000-0000-4000-9000-000000000001',
  '00000000-0000-0000-0000-000000009936',
  'test',
  '{"messages":[]}',
  '{"messages":[]}',
  'gpt-4.1-mini',
  true
);

select set_config('app.demo_seed', 'on', true);
savepoint production_seeded_rows;
update public.deployment_environment
set name = 'production'
where id = 1;

create temporary table demo_production_guard_results (
  table_name text not null,
  update_message text,
  insert_message text
);

do $$
declare
  target_table text;
  update_message text;
  insert_message text;
  insert_columns text;
  select_columns text;
begin
  foreach target_table in array array[
    'contacts',
    'conversations',
    'messages',
    'activities',
    'sales',
    'visits',
    'tasks',
    'scheduled_messages',
    'cadence_runs',
    'notifications',
    'ai_usage_events',
    'ai_turns'
  ]
  loop
    update_message := null;
    begin
      execute pg_catalog.format(
        'update public.%I set is_demo = true where is_demo',
        target_table
      );
    exception
      when others then
        get stacked diagnostics update_message = message_text;
    end;

    select
      pg_catalog.string_agg(
        pg_catalog.format('%I', column_info.column_name),
        ', '
        order by column_info.ordinal_position
      ),
      pg_catalog.string_agg(
        pg_catalog.format('demo_row.%I', column_info.column_name),
        ', '
        order by column_info.ordinal_position
      )
    into insert_columns, select_columns
    from information_schema.columns as column_info
    where column_info.table_schema = 'public'
      and column_info.table_name = target_table
      and column_info.column_name <> 'id'
      and column_info.is_generated = 'NEVER'
      and column_info.is_identity = 'NO';

    insert_message := null;
    begin
      execute pg_catalog.format(
        'insert into public.%I (%s) select %s from public.%I as demo_row where demo_row.is_demo limit 1',
        target_table,
        insert_columns,
        select_columns,
        target_table
      );
    exception
      when others then
        get stacked diagnostics insert_message = message_text;
    end;

    insert into pg_temp.demo_production_guard_results (
      table_name,
      update_message,
      insert_message
    )
    values (target_table, update_message, insert_message);
  end loop;
end;
$$;

select is(
  (
    select pg_catalog.count(*)::integer
    from pg_temp.demo_production_guard_results
    where update_message = 'demo_data_not_allowed_in_production'
  ),
  12,
  'production rejects demo updates on every flagged table'
);
select is(
  (
    select pg_catalog.string_agg(
      table_name || ': ' || coalesce(insert_message, '<no error>'),
      ', '
      order by table_name
    )
    from pg_temp.demo_production_guard_results
    where insert_message is distinct from 'demo_data_not_allowed_in_production'
  ),
  null::text,
  'production rejects demo inserts on every flagged table'
);

select throws_ok(
  $$insert into public.contacts (id, name, phone_e164, is_demo)
    values (
      '00000000-0000-0000-0000-000000009937',
      'Production insert check',
      '+5562900000994',
      true
    )$$,
  'P0001',
  'demo_data_not_allowed_in_production',
  'production rejects demo contact inserts'
);
select set_config('app.demo_seed', 'off', true);

create temporary table demo_guard_probe (is_demo boolean not null);
create trigger demo_guard_probe_reject
before insert or update of is_demo on pg_temp.demo_guard_probe
for each row
execute function public.reject_demo_in_production();
insert into pg_temp.demo_guard_probe values (false);
select throws_ok(
  $$insert into pg_temp.demo_guard_probe values (true)$$,
  'P0001',
  'demo_data_not_allowed_in_production',
  'shared production guard rejects demo inserts'
);
select throws_ok(
  $$update pg_temp.demo_guard_probe set is_demo = true$$,
  'P0001',
  'demo_data_not_allowed_in_production',
  'shared production guard rejects demo updates'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from pg_catalog.pg_trigger as tg
    join pg_catalog.pg_class as relation
      on relation.oid = tg.tgrelid
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public'
      and tg.tgname like '%_reject_demo_in_production'
      and not tg.tgisinternal
      and (tg.tgtype & 20) = 20
  ),
  12,
  'production rejection trigger is attached to all twelve flagged tables'
);

select ok(
  pg_catalog.strpos(
    pg_catalog.lower(pg_catalog.pg_get_functiondef(
      'public.process_follow_ups(timestamptz)'::regprocedure
    )),
    'contact.is_demo = false'
  ) > 0
  and pg_catalog.strpos(
    pg_catalog.lower(pg_catalog.pg_get_functiondef(
      'public.process_recovery(timestamptz)'::regprocedure
    )),
    'contact.is_demo = false'
  ) > 0
  and pg_catalog.strpos(
    pg_catalog.lower(pg_catalog.pg_get_functiondef(
      'public.process_back_in_stock(uuid,uuid)'::regprocedure
    )),
    'contact.is_demo = false'
  ) > 0,
  'cadence, recovery, and back-in-stock automation queries exclude demos'
);
select ok(
  pg_catalog.strpos(
    pg_catalog.lower(pg_catalog.pg_get_functiondef(
      'public.claim_outbound_messages(uuid,integer)'::regprocedure
    )),
    'not exists'
  ) > 0
  and pg_catalog.strpos(
    pg_catalog.lower(pg_catalog.pg_get_functiondef(
      'public.claim_outbound_messages(uuid,integer)'::regprocedure
    )),
    'and contact.is_demo'
  ) > 0,
  'outbound claim query excludes demo contacts'
);

select ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.demo_data_counts()',
    'execute'
  )
  and pg_catalog.has_function_privilege(
    'authenticated',
    'public.remove_demo_data()',
    'execute'
  ),
  'admins can call demo counts and removal functions'
);

select set_config(
  'request.jwt.claims',
  '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000009901"}',
  true
);
set local role authenticated;
select throws_ok(
  $$select public.demo_data_counts()$$,
  '42501',
  'demo_admin_only',
  'non-admin cannot read demo counts'
);
select throws_ok(
  $$select public.remove_demo_data()$$,
  '42501',
  'demo_admin_only',
  'non-admin cannot remove demo data'
);
reset role;

select set_config(
  'request.jwt.claims',
  '{"role":"authenticated","sub":"00000000-0000-0000-0000-000000009902"}',
  true
);
set local role authenticated;
select is(
  (public.demo_data_counts() ->> 'contacts')::integer,
  40,
  'admin can read demo counts'
);
select is(
  (public.remove_demo_data() ->> 'contacts')::integer,
  40,
  'admin removes all seeded demo contacts'
);
select is(
  (public.demo_data_counts() ->> 'total')::integer,
  0,
  'demo counts are zero after removal'
);
reset role;

select is(
  (
    select pg_catalog.count(*)::integer
    from public.contacts
    where id = '00000000-0000-0000-0000-000000009921'
      and not is_demo
  ),
  1,
  'removal preserves non-demo contacts'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.conversations
    where id = '00000000-0000-0000-0000-000000009922'
      and not is_demo
  ),
  1,
  'removal preserves non-demo conversations'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.audit_log as audit_entry
    where audit_entry.action = 'demo_data_removed'
      and audit_entry.old is not null
      and audit_entry.new is null
      and audit_entry.old ? 'contacts'
      and not (audit_entry.old ? 'name')
  ),
  1,
  'removal writes exactly one audit entry containing counts only'
);

select set_config('request.jwt.claims', '{"role":"service_role"}', true);
update public.cost_settings
set ai_budget_usd = 1,
    budget_alert_month = null
where id = 1;
select set_config(
  'test.demo_data.month_start',
  pg_catalog.date_trunc(
    'month',
    pg_catalog.now() at time zone 'America/Sao_Paulo'
  )::date::text,
  true
);
select set_config(
  'test.demo_data.ai_budget_notifications_before',
  (
    select pg_catalog.count(*)::text
    from public.notifications
    where type = 'ai_budget'
  ),
  true
);
select lives_ok(
  $$
    select public.seed_demo_data(
      (
        pg_catalog.date_trunc(
          'month',
          pg_catalog.now() at time zone 'America/Sao_Paulo'
        ) + interval '30 days'
      ) at time zone 'America/Sao_Paulo'
    )
  $$,
  'demo usage can be seeded for the budget alert test'
);
select ok(
  (
    select coalesce(pg_catalog.sum(event.cost_usd), 0) > 0.8
    from public.ai_usage_events as event
    where event.is_demo
      and event.created_at >= current_setting('test.demo_data.month_start')::date
        ::timestamp without time zone at time zone 'America/Sao_Paulo'
      and event.created_at < (
        current_setting('test.demo_data.month_start')::date + interval '1 month'
      )::date::timestamp without time zone at time zone 'America/Sao_Paulo'
  ),
  'seeded demo usage exceeds 80 percent of the budget'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications
    where type = 'ai_budget'
  ),
  current_setting('test.demo_data.ai_budget_notifications_before')::integer,
  'demo seed usage does not create a budget alert'
);
select is(
  (
    select budget_alert_month
    from public.cost_settings
    where id = 1
  ),
  null::date,
  'demo seed usage does not set the monthly alert marker'
);

insert into public.ai_usage_events (
  created_at,
  purpose,
  mode,
  model,
  cost_usd,
  price_version,
  conversation_id,
  is_demo
)
values (
  (
    current_setting('test.demo_data.month_start')::date::timestamp
      without time zone at time zone 'America/Sao_Paulo'
  ) + interval '1 day',
  'test_reply',
  'test',
  'gpt-4.1-mini',
  0.10,
  'demo-budget-filter-test',
  '00000000-0000-0000-0000-000000009922',
  false
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications
    where type = 'ai_budget'
  ),
  current_setting('test.demo_data.ai_budget_notifications_before')::integer,
  'monthly budget spend excludes seeded demo usage'
);
select is(
  (
    select budget_alert_month
    from public.cost_settings
    where id = 1
  ),
  null::date,
  'non-demo usage below the threshold leaves the marker unchanged'
);

select counts as seed_counts
from pg_temp.demo_seed_result;

select * from finish();
rollback;
