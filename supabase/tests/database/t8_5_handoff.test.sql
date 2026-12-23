begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config(
  'test.t8_5.today',
  (pg_catalog.now() at time zone 'America/Sao_Paulo')::date::text,
  true
);
select set_config(
  'test.t8_5.weekday1',
  (
    select (today.local_date + day.day_offset)::text
    from (
      select (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
        as local_date
    ) as today
    cross join pg_catalog.generate_series(1, 30) as day(day_offset)
    where extract(isodow from today.local_date + day.day_offset)::integer
      between 1 and 5
      and not exists (
        select 1
        from public.holidays as holiday
        where holiday.date = today.local_date + day.day_offset
      )
    order by day.day_offset
    limit 1
  ),
  true
);
select set_config(
  'test.t8_5.weekday2',
  (
    select (first_weekday.day + next_day.day_offset)::text
    from (
      select current_setting('test.t8_5.weekday1')::date as day
    ) as first_weekday
    cross join pg_catalog.generate_series(1, 30) as next_day(day_offset)
    where extract(
      isodow from first_weekday.day + next_day.day_offset
    )::integer between 1 and 5
      and not exists (
        select 1
        from public.holidays as holiday
        where holiday.date = first_weekday.day + next_day.day_offset
      )
    order by next_day.day_offset
    limit 1
  ),
  true
);
select set_config(
  'test.t8_5.sunday',
  (
    (
      (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
      + (
        (
          7 - extract(
            dow from pg_catalog.now() at time zone 'America/Sao_Paulo'
          )::integer
        ) % 7
      )
      + 7
    )::date
  )::text,
  true
);

create function pg_temp.sqlstate_is(p_sql text, p_expected text)
returns boolean
language plpgsql
as $$
declare
  actual_state text;
begin
  execute p_sql;
  return false;
exception
  when others then
    get stacked diagnostics actual_state = returned_sqlstate;
    return actual_state = p_expected;
end;
$$;

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000008501',
    't8-5-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Ana Administradora"}'
  ),
  (
    '00000000-0000-0000-0000-000000008502',
    't8-5-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Marina Gerente"}'
  ),
  (
    '00000000-0000-0000-0000-000000008503',
    't8-5-seller-a@example.test',
    '{"role":"seller"}',
    '{"full_name":"Bruna Costa"}'
  ),
  (
    '00000000-0000-0000-0000-000000008504',
    't8-5-seller-b@example.test',
    '{"role":"seller"}',
    '{"full_name":"Eduardo Dias"}'
  );

update public.profiles
set rr_enabled = true,
    rr_order = 1
where id = '00000000-0000-0000-0000-000000008503';

update public.profiles
set rr_enabled = true,
    rr_order = 2
where id = '00000000-0000-0000-0000-000000008504';

insert into public.products (id, brand, model, price, active)
values
  (
    '00000000-0000-0000-0000-000000008601',
    'Zenthor',
    'T8.5 Active Product',
    1000,
    true
  ),
  (
    '00000000-0000-0000-0000-000000008602',
    'Zenthor',
    'T8.5 Inactive Product',
    1000,
    false
  );

insert into public.contacts (
  id,
  name,
  phone_e164,
  city,
  stage_id,
  assignee_kind,
  assignee_user_id,
  opt_out
)
values
  (
    '00000000-0000-0000-0000-000000008511',
    'Visit Success',
    '+5511990008511',
    'goiania',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000008503',
    false
  ),
  (
    '00000000-0000-0000-0000-000000008512',
    'City Unknown',
    '+5511990008512',
    null,
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false
  ),
  (
    '00000000-0000-0000-0000-000000008513',
    'Other City',
    '+5511990008513',
    'Anápolis',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false
  ),
  (
    '00000000-0000-0000-0000-000000008514',
    'Won Contact',
    '+5511990008514',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'won'),
    'none',
    null,
    false
  ),
  (
    '00000000-0000-0000-0000-000000008515',
    'Lost Contact',
    '+5511990008515',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'none',
    null,
    false
  ),
  (
    '00000000-0000-0000-0000-000000008516',
    'M6 Visit',
    '+5511990008516',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000008503',
    false
  ),
  (
    '00000000-0000-0000-0000-000000008517',
    'Time Validation',
    '+5511990008517',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000008503',
    false
  ),
  (
    '00000000-0000-0000-0000-000000008518',
    'Inactive Product',
    '+5511990008518',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000008503',
    false
  ),
  (
    '00000000-0000-0000-0000-000000008519',
    'No Seller',
    '+5511990008519',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false
  ),
  (
    '00000000-0000-0000-0000-000000008520',
    'Ana Costa',
    '+5511990008520',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false
  ),
  (
    '00000000-0000-0000-0000-000000008521',
    'Sales Stage Contact',
    '+5511990008521',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'attended'),
    'user',
    '00000000-0000-0000-0000-000000008503',
    false
  ),
  (
    '00000000-0000-0000-0000-000000008522',
    'AI Visit Contact',
    '+5511990008522',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    false
  ),
  (
    '00000000-0000-0000-0000-000000008523',
    'Opted Out Contact',
    '+5511990008523',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000008503',
    true
  ),
  (
    '00000000-0000-0000-0000-000000008524',
    'Other Inbox Contact',
    '+5511990008524',
    'Goiânia',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000008503',
    false
  );

insert into public.conversations (channel_id, contact_id, inbox)
select
  channel.id,
  contact.id,
  case
    when contact.id = '00000000-0000-0000-0000-000000008524'
      then 'other'::public.inbox_kind
    else 'sales'::public.inbox_kind
  end
from public.contacts as contact
cross join lateral (
  select id
  from public.channels
  order by created_at
  limit 1
) as channel
where contact.id between
  '00000000-0000-0000-0000-000000008511'::uuid
  and '00000000-0000-0000-0000-000000008524'::uuid;

update public.ai_settings
set visit_cities = array['Goiânia']::text[]
where id = 1;

update public.round_robin_state
set last_user_id = '00000000-0000-0000-0000-000000008503',
    updated_at = '2026-12-14T10:00:00Z'
where id = 1;

select is(
  public.pick_round_robin_seller(),
  '00000000-0000-0000-0000-000000008504'::uuid,
  'round robin selects the next seller'
);

select is(
  public.pick_round_robin_seller(),
  '00000000-0000-0000-0000-000000008503'::uuid,
  'round robin wraps to the first seller'
);

update public.round_robin_state
set last_user_id = '00000000-0000-0000-0000-000000008502'
where id = 1;

select is(
  public.pick_round_robin_seller(),
  '00000000-0000-0000-0000-000000008503'::uuid,
  'round robin starts at the first seller when the previous user is not in the pool'
);

update public.profiles
set rr_enabled = false
where id in (
  '00000000-0000-0000-0000-000000008503',
  '00000000-0000-0000-0000-000000008504'
);
update public.round_robin_state
set last_user_id = '00000000-0000-0000-0000-000000008503',
    updated_at = '2026-12-14T10:00:00Z'
where id = 1;

select is(
  public.pick_round_robin_seller(),
  null::uuid,
  'round robin returns null for an empty pool'
);

select is(
  (
    select updated_at
    from public.round_robin_state
    where id = 1
  ),
  '2026-12-14T10:00:00Z'::timestamptz,
  'empty round robin does not update its state'
);

update public.profiles
set rr_enabled = true
where id in (
  '00000000-0000-0000-0000-000000008503',
  '00000000-0000-0000-0000-000000008504'
);
update public.round_robin_state
set last_user_id = '00000000-0000-0000-0000-000000008503'
where id = 1;

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008599',
      pg_catalog.now() + interval '1 day'
    )
  $$,
  '22023',
  'contact_not_found',
  'AI visit requires an existing contact'
);

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008514',
      pg_catalog.now() + interval '1 day'
    )
  $$,
  '22023',
  'contact_closed',
  'AI cannot schedule a visit for a won contact'
);

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008515',
      pg_catalog.now() + interval '1 day'
    )
  $$,
  '22023',
  'contact_closed',
  'AI cannot schedule a visit for a lost contact'
);

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008512',
      pg_catalog.now() + interval '1 day'
    )
  $$,
  '22023',
  'city_unknown',
  'AI visit requires a city'
);

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008513',
      pg_catalog.now() + interval '1 day'
    )
  $$,
  '22023',
  'other_city',
  'AI visit rejects a city outside configured visit cities'
);

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008517',
      pg_catalog.now() - interval '1 hour'
    )
  $$,
  '22023',
  'in_past',
  'AI visit cannot be scheduled in the past'
);

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008517',
      (
        current_setting('test.t8_5.sunday')::date + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    )
  $$,
  '22023',
  'outside_opening_hours',
  'AI visit rejects a closed Sunday'
);

select lives_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008511',
      (
        current_setting('test.t8_5.weekday1')::date + time '10:00'
      ) at time zone 'America/Sao_Paulo',
      '00000000-0000-0000-0000-000000008601'
    )
  $$,
  'AI visit accepts an accent-insensitive configured city'
);

select is(
  (
    select visit.created_by_kind
    from public.visits as visit
    where visit.contact_id = '00000000-0000-0000-0000-000000008511'
      and visit.status = 'scheduled'
  ),
  'ai'::public.visit_created_by_kind,
  'AI visit is attributed to AI'
);

select is(
  (
    select visit.duration_min
    from public.visits as visit
    where visit.contact_id = '00000000-0000-0000-0000-000000008511'
      and visit.status = 'scheduled'
  ),
  60::smallint,
  'AI visit duration is 60 minutes'
);

select is(
  (
    select contact.assignee_user_id
    from public.contacts as contact
    where contact.id = '00000000-0000-0000-0000-000000008511'
  ),
  '00000000-0000-0000-0000-000000008503'::uuid,
  'AI visit does not change the contact assignee'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000008511'
  ),
  'visit_scheduled'::public.stage_system_kind,
  'AI visit moves the contact to Visita agendada'
);

select is(
  (
    select activity.actor_kind
    from public.activities as activity
    where activity.contact_id = '00000000-0000-0000-0000-000000008511'
      and activity.type = 'visit_scheduled'
    order by activity.id desc
    limit 1
  ),
  'ai'::public.actor_kind,
  'AI visit activity is attributed to AI'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.scheduled_messages as message
    where message.contact_id = '00000000-0000-0000-0000-000000008511'
      and message.code = 'M5'
      and message.status = 'scheduled'
  ),
  1,
  'AI visit plans the enabled M5 confirmation'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.scheduled_messages as message
    where message.contact_id = '00000000-0000-0000-0000-000000008511'
      and message.code = 'M6'
  ),
  0,
  'AI visit plans no M6 confirmation'
);

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008511',
      (
        current_setting('test.t8_5.weekday2')::date + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    )
  $$,
  '22023',
  'already_scheduled',
  'AI visit rejects a second scheduled visit'
);

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008518',
      (
        current_setting('test.t8_5.weekday2')::date + time '10:00'
      ) at time zone 'America/Sao_Paulo',
      '00000000-0000-0000-0000-000000008602'
    )
  $$,
  '22023',
  'product_inactive',
  'AI visit rejects an inactive product'
);

select lives_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008516',
      (
        current_setting('test.t8_5.weekday2')::date + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    )
  $$,
  'AI visit schedules with M6 removed'
);

select is(
  (
    select visit.send_reminder_m6
    from public.visits as visit
    where visit.contact_id = '00000000-0000-0000-0000-000000008516'
      and visit.status = 'scheduled'
  ),
  false,
  'AI visit keeps the deprecated reminder field false'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.scheduled_messages as message
    where message.contact_id = '00000000-0000-0000-0000-000000008516'
      and message.code = 'M6'
      and message.status = 'scheduled'
  ),
  0,
  'AI visit plans no M6 when the legacy parameter is absent'
);

update public.profiles
set rr_enabled = false
where id in (
  '00000000-0000-0000-0000-000000008503',
  '00000000-0000-0000-0000-000000008504'
);
update public.round_robin_state
set last_user_id = '00000000-0000-0000-0000-000000008503'
where id = 1;

select throws_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008519',
      (
        current_setting('test.t8_5.weekday2')::date + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    )
  $$,
  '22023',
  'no_seller',
  'AI visit requires a seller'
);

update public.profiles
set rr_enabled = true
where id in (
  '00000000-0000-0000-0000-000000008503',
  '00000000-0000-0000-0000-000000008504'
);
update public.round_robin_state
set last_user_id = '00000000-0000-0000-0000-000000008503'
where id = 1;

select is(
  (
    select result.seller_id
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008520'
      ),
      'human_request',
      false,
      null,
      null,
      null
    ) as result
  ),
  '00000000-0000-0000-0000-000000008504'::uuid,
  'handoff assigns the next round-robin seller'
);

select is(
  (
    select result.seller_name
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008520'
      ),
      'human_request',
      false,
      null,
      null,
      null
    ) as result
  ),
  'Eduardo',
  'idempotent handoff returns the seller first name'
);

select is(
  (
    select contact.qualification_incomplete
    from public.contacts as contact
    where contact.id = '00000000-0000-0000-0000-000000008520'
  ),
  true,
  'handoff stores incomplete qualification'
);

select is(
  (
    select conversation.ai_paused
    from public.conversations as conversation
    where conversation.contact_id = '00000000-0000-0000-0000-000000008520'
  ),
  true,
  'handoff pauses the AI'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000008520'
  ),
  'negotiating'::public.stage_system_kind,
  'handoff moves a presales contact to the earliest active sales stage'
);

select is(
  (
    select message.body
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where conversation.contact_id = '00000000-0000-0000-0000-000000008520'
      and message.sender_kind = 'system'
    order by message.created_at desc
    limit 1
  ),
  'A IA passou a conversa para Eduardo.',
  'handoff inserts the seller system notice'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where conversation.contact_id = '00000000-0000-0000-0000-000000008520'
      and message.sender_kind = 'ai'
  ),
  0,
  'handoff_contact does not insert an AI transition message'
);

select is(
  (
    select activity.actor_kind
    from public.activities as activity
    where activity.contact_id = '00000000-0000-0000-0000-000000008520'
      and activity.type = 'ai_handoff'
    order by activity.id desc
    limit 1
  ),
  'ai'::public.actor_kind,
  'handoff activity is attributed to AI'
);

select is(
  (
    select notification.body
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-0000-0000-000000008520'
      and notification.type = 'handoff'
  ),
  'Pediu para falar com um vendedor · qualificação incompleta',
  'seller notification includes the pt-BR reason and incomplete qualification'
);

select is(
  (
    select notification.link
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-0000-0000-000000008520'
      and notification.type = 'handoff'
  ),
  '/conversas?c=' || (
    select conversation.id::text
    from public.conversations as conversation
    where conversation.contact_id = '00000000-0000-0000-0000-000000008520'
  ),
  'seller notification links to the conversation'
);

select is(
  (
    select conversation.ai_summary
    from public.conversations as conversation
    where conversation.contact_id = '00000000-0000-0000-0000-000000008520'
  ),
  null::text,
  'handoff does not write a conversation AI summary'
);

select is(
  (
    select result.already_handed_off
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008520'
      ),
      'other',
      true,
      null,
      null,
      null
    ) as result
  ),
  true,
  'a second handoff call reports already_handed_off'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where conversation.contact_id = '00000000-0000-0000-0000-000000008520'
  ),
  1,
  'idempotent handoff does not add messages'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-0000-0000-000000008520'
  ),
  1,
  'idempotent handoff does not add notifications'
);

update public.round_robin_state
set last_user_id = '00000000-0000-0000-0000-000000008503'
where id = 1;

select lives_ok(
  $$
    select *
    from public.ai_schedule_visit(
      '00000000-0000-0000-0000-000000008522',
      (
        current_setting('test.t8_5.weekday2')::date + time '10:00'
      ) at time zone 'America/Sao_Paulo'
    )
  $$,
  'AI visit selects a seller for the later handoff'
);

select is(
  (
    select state.last_user_id
    from public.round_robin_state as state
    where state.id = 1
  ),
  '00000000-0000-0000-0000-000000008504'::uuid,
  'AI visit advances round robin to the visit seller'
);

select is(
  (
    select result.seller_id
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008522'
      ),
      'visit_scheduled',
      true,
      null,
      null,
      null
    ) as result
  ),
  '00000000-0000-0000-0000-000000008504'::uuid,
  'handoff reuses the seller from the scheduled AI visit'
);

select is(
  (
    select state.last_user_id
    from public.round_robin_state as state
    where state.id = 1
  ),
  '00000000-0000-0000-0000-000000008504'::uuid,
  'reusing the AI visit seller does not advance round robin'
);

select is(
  (
    select stage.system_kind
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-0000-0000-000000008521'
  ),
  'attended'::public.stage_system_kind,
  'handoff preserves an existing sales stage'
);

select is(
  (
    select contact.qualification_incomplete
    from public.contacts as contact
    where contact.id = '00000000-0000-0000-0000-000000008521'
  ),
  false,
  'handoff stores complete qualification'
);

update public.profiles
set rr_enabled = false
where id in (
  '00000000-0000-0000-0000-000000008503',
  '00000000-0000-0000-0000-000000008504'
);
update public.round_robin_state
set last_user_id = '00000000-0000-0000-0000-000000008503'
where id = 1;

select is(
  (
    select result.seller_id
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008519'
      ),
      'other_city',
      false,
      null,
      null,
      null
    ) as result
  ),
  null::uuid,
  'handoff leaves a contact unassigned when the round-robin pool is empty'
);

select is(
  (
    select contact.assignee_kind
    from public.contacts as contact
    where contact.id = '00000000-0000-0000-0000-000000008519'
  ),
  'none'::public.assignee_kind,
  'unassigned handoff sets assignee_kind to none'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-0000-0000-000000008519'
      and notification.type = 'handoff_unassigned'
      and notification.user_id in (
        '00000000-0000-0000-0000-000000008501',
        '00000000-0000-0000-0000-000000008502'
      )
  ),
  2,
  'unassigned handoff notifies active managers and admins'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-0000-0000-000000008519'
      and notification.user_id in (
        '00000000-0000-0000-0000-000000008503',
        '00000000-0000-0000-0000-000000008504'
      )
  ),
  0,
  'unassigned handoff does not notify profiles without contacts.reassign'
);

select is(
  (
    select message.body
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where conversation.contact_id = '00000000-0000-0000-0000-000000008519'
      and message.sender_kind = 'system'
  ),
  'A IA passou a conversa. Nenhum vendedor no rodízio.',
  'unassigned handoff inserts the no-seller system notice'
);

select is(
  (
    select result.seller_id
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008519'
      ),
      'other_city',
      false,
      null,
      null,
      null
    ) as result
  ),
  null::uuid,
  'idempotent unassigned handoff returns no seller'
);

select is(
  (
    select result.seller_name
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008519'
      ),
      'other_city',
      false,
      null,
      null,
      null
    ) as result
  ),
  'um vendedor',
  'idempotent unassigned handoff uses the fallback seller name'
);

select is(
  (
    select result.already_handed_off
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008519'
      ),
      'other_city',
      false,
      null,
      null,
      null
    ) as result
  ),
  true,
  'a repeated unassigned handoff reports already_handed_off'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where conversation.contact_id = '00000000-0000-0000-0000-000000008519'
  ),
  1,
  'repeated unassigned handoff adds no messages'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.activities as activity
    where activity.contact_id = '00000000-0000-0000-0000-000000008519'
      and activity.type = 'ai_handoff'::public.activity_type
  ),
  1,
  'repeated unassigned handoff adds no activities'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-0000-0000-000000008519'
  ),
  2,
  'repeated unassigned handoff adds no notifications'
);

update public.conversations
set ai_paused = false
where contact_id = '00000000-0000-0000-0000-000000008519';

select is(
  (
    select result.already_handed_off
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008519'
      ),
      'other_city',
      false,
      null,
      null,
      null
    ) as result
  ),
  false,
  'resumed unassigned contact can be handed off again'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where conversation.contact_id = '00000000-0000-0000-0000-000000008519'
  ),
  2,
  'resumed unassigned handoff creates new messages'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.activities as activity
    where activity.contact_id = '00000000-0000-0000-0000-000000008519'
      and activity.type = 'ai_handoff'::public.activity_type
  ),
  2,
  'resumed unassigned handoff creates a new activity'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-0000-0000-000000008519'
  ),
  4,
  'resumed unassigned handoff creates new notifications'
);

update public.profiles
set rr_enabled = true
where id in (
  '00000000-0000-0000-0000-000000008503',
  '00000000-0000-0000-0000-000000008504'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008523'
      ),
      'qualified',
      true,
      null,
      null,
      null
    )
  $$,
  'opted-out contact handoff is recorded without a transition message'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    where conversation.contact_id = '00000000-0000-0000-0000-000000008523'
      and message.sender_kind = 'ai'
  ),
  0,
  'opted-out contact has no queued AI transition'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      (
        select conversation.id
        from public.conversations as conversation
        where conversation.contact_id = '00000000-0000-0000-0000-000000008524'
      ),
      'qualified',
      true,
      null,
      null,
      null
    )
  $$,
  'non-sales handoff is recorded without a transition message'
);

create temporary table handoff_reason_fixtures (
  ordinal integer primary key,
  contact_id uuid not null,
  conversation_id uuid not null,
  reason text not null,
  question text
) on commit drop;

insert into handoff_reason_fixtures (
  ordinal,
  contact_id,
  conversation_id,
  reason,
  question
)
select
  reason.ordinality::integer,
  (
    '00000000-0000-4000-8000-'
    || pg_catalog.lpad((8534 + reason.ordinality)::text, 12, '0')
  )::uuid,
  (
    '00000000-0000-4000-8000-'
    || pg_catalog.lpad((8634 + reason.ordinality)::text, 12, '0')
  )::uuid,
  reason.value,
  case when reason.value = 'cannot_answer' then 'Qual é o prazo?' else null end
from pg_catalog.unnest(array[
  'price_question',
  'human_request',
  'negotiation',
  'financing',
  'resale',
  'cannot_answer',
  'other_city',
  'qualified',
  'visit_scheduled',
  'other'
]) with ordinality as reason(value, ordinality);

insert into public.contacts (id, name, phone_e164, stage_id)
select
  fixture.contact_id,
  'Handoff reason ' || fixture.reason,
  '+551199000' || pg_catalog.lpad(fixture.ordinal::text, 4, '0'),
  (select id from public.pipeline_stages where system_kind = 'new_lead')
from handoff_reason_fixtures as fixture;

insert into public.conversations (id, channel_id, contact_id)
select
  fixture.conversation_id,
  (select id from public.channels order by created_at limit 1),
  fixture.contact_id
from handoff_reason_fixtures as fixture;

do $$
declare
  fixture record;
begin
  for fixture in
    select *
    from handoff_reason_fixtures
    order by ordinal
  loop
    perform public.handoff_contact(
      fixture.conversation_id,
      fixture.reason,
      true,
      fixture.question,
      pg_catalog.now(),
      null
    );
  end loop;
end;
$$;

select results_eq(
  $$
    select contact.handoff_reason, contact.handoff_question
    from public.contacts as contact
    join handoff_reason_fixtures as fixture
      on fixture.contact_id = contact.id
    order by fixture.ordinal
  $$,
  $$
    values
      ('price_question'::text, null::text),
      ('human_request'::text, null::text),
      ('negotiation'::text, null::text),
      ('financing'::text, null::text),
      ('resale'::text, null::text),
      ('cannot_answer'::text, 'Qual é o prazo?'::text),
      ('other_city'::text, null::text),
      ('qualified'::text, null::text),
      ('visit_scheduled'::text, null::text),
      ('other'::text, null::text)
  $$,
  'all sales handoff reasons persist and only cannot_answer stores a question'
);

select ok(
  pg_temp.sqlstate_is(
    $$
      select *
      from public.handoff_contact(
        '00000000-0000-4000-8000-000000008520',
        'unknown_reason',
        false,
        null,
        null,
        null
      )
    $$,
    '22023'
  ),
  'handoff_contact rejects reasons outside the fixed list'
);

select ok(
  pg_temp.sqlstate_is(
    $$
      select *
      from public.handoff_contact(
        '00000000-0000-4000-8000-000000008520',
        'human_request',
        false,
        'unexpected question',
        null,
        null
      )
    $$,
    '22023'
  ),
  'handoff_contact rejects questions for reasons other than cannot_answer'
);

select ok(
  pg_temp.sqlstate_is(
    $$
      update public.ai_settings
      set workshop_user_id = '00000000-0000-0000-0000-000000008503'
      where id = 1
    $$,
    '23514'
  ),
  'workshop responsibility rejects profiles without contacts.view_all'
);

update public.profiles
set active = false
where id = '00000000-0000-0000-0000-000000008502';

select ok(
  pg_temp.sqlstate_is(
    $$
      update public.ai_settings
      set workshop_user_id = '00000000-0000-0000-0000-000000008502'
      where id = 1
    $$,
    '23514'
  ),
  'workshop responsibility rejects inactive profiles'
);

update public.profiles
set active = true
where id = '00000000-0000-0000-0000-000000008502';

select set_config(
  'test.t8_5.notify_at',
  (pg_catalog.now() + interval '1 hour')::text,
  true
);

update public.ai_settings
set workshop_user_id = '00000000-0000-0000-0000-000000008502'
where id = 1;

insert into public.contacts (
  id,
  name,
  phone_e164,
  status,
  stage_id,
  assignee_kind,
  assignee_user_id,
  qualification_incomplete,
  in_goiania,
  purchase_type,
  payment_interest,
  color_interest,
  usage,
  daily_distance_km
)
values (
  '00000000-0000-4000-8000-000000008525',
  'Workshop Customer',
  '+15550108525',
  'customer',
  (select id from public.pipeline_stages where system_kind = 'new_lead'),
  'user',
  '00000000-0000-0000-0000-000000008503',
  true,
  true,
  'own_use',
  array['pix'],
  'Azul',
  'work',
  25
);

insert into public.conversations (id, channel_id, contact_id)
values (
  '00000000-0000-4000-8000-000000008625',
  (select id from public.channels order by created_at limit 1),
  '00000000-0000-4000-8000-000000008525'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000008625',
      'workshop',
      false,
      null,
      current_setting('test.t8_5.notify_at')::timestamptz,
      current_setting('test.t8_5.notify_at')::timestamptz
    )
  $$,
  'workshop handoff completes without assigning sales rotation'
);

select ok(
  (
    select contact.stage_id = (
        select stage.id
        from public.pipeline_stages as stage
        where stage.system_kind = 'new_lead'
      )
      and contact.assignee_kind = 'user'::public.assignee_kind
      and contact.assignee_user_id = '00000000-0000-0000-0000-000000008503'
      and contact.qualification_incomplete
      and contact.in_goiania
      and contact.purchase_type = 'own_use'
      and contact.payment_interest = array['pix']::text[]
      and contact.color_interest = 'Azul'
      and contact.usage = 'work'
      and contact.daily_distance_km = 25
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000008525'
  ),
  'workshop handoff preserves sales assignment, stage, and qualification'
);

select ok(
  (
    select contact.handoff_reason = 'workshop'
      and contact.handoff_at is not null
      and contact.handoff_alert_at is null
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000008525'
  )
  and (
    select conversation.ai_paused
      and conversation.inbox = 'other'::public.inbox_kind
    from public.conversations as conversation
    where conversation.id = '00000000-0000-4000-8000-000000008625'
  ),
  'workshop handoff records its reason, pauses AI, routes to other, and has no alert'
);

select is(
  (
    select activity.payload ->> 'reason'
    from public.activities as activity
    where activity.contact_id = '00000000-0000-4000-8000-000000008525'
      and activity.type = 'ai_handoff'
  ),
  'workshop',
  'workshop activity records the workshop reason'
);

select ok(
  (
    select notification.type = 'workshop'
      and notification.title = 'Oficina: Workshop Customer'
      and notification.available_at =
        current_setting('test.t8_5.notify_at')::timestamptz
      and notification.link = '/conversas?c=00000000-0000-4000-8000-000000008625'
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-4000-8000-000000008525'
  ),
  'workshop notifies the configured user at its availability time'
);

update public.ai_settings
set workshop_user_id = null
where id = 1;

insert into public.contacts (id, name, phone_e164, status, stage_id)
values (
  '00000000-0000-4000-8000-000000008526',
  'Workshop Fallback',
  '+15550108526',
  'customer',
  (select id from public.pipeline_stages where system_kind = 'new_lead')
);

insert into public.conversations (id, channel_id, contact_id)
values (
  '00000000-0000-4000-8000-000000008626',
  (select id from public.channels order by created_at limit 1),
  '00000000-0000-4000-8000-000000008526'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000008626',
      'workshop',
      true,
      null,
      pg_catalog.now(),
      null
    )
  $$,
  'workshop handoff without a configured user falls back to managers'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-4000-8000-000000008526'
      and notification.type = 'handoff_unassigned'
      and notification.user_id in (
        '00000000-0000-0000-0000-000000008501',
        '00000000-0000-0000-0000-000000008502'
      )
  ),
  2,
  'unconfigured workshop fallback notifies active managers and admins'
);

update public.ai_settings
set workshop_user_id = '00000000-0000-0000-0000-000000008502'
where id = 1;

update public.profiles
set active = false
where id = '00000000-0000-0000-0000-000000008502';

insert into public.contacts (id, name, phone_e164, status, stage_id)
values (
  '00000000-0000-4000-8000-000000008527',
  'Inactive Workshop Fallback',
  '+15550108527',
  'customer',
  (select id from public.pipeline_stages where system_kind = 'new_lead')
);

insert into public.conversations (id, channel_id, contact_id)
values (
  '00000000-0000-4000-8000-000000008627',
  (select id from public.channels order by created_at limit 1),
  '00000000-0000-4000-8000-000000008527'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000008627',
      'workshop',
      true,
      null,
      pg_catalog.now(),
      null
    )
  $$,
  'inactive workshop user falls back to active managers'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-4000-8000-000000008527'
      and notification.type = 'handoff_unassigned'
      and notification.user_id = '00000000-0000-0000-0000-000000008501'
  ),
  1,
  'inactive workshop user is excluded from manager fallback'
);

update public.profiles
set active = true
where id = '00000000-0000-0000-0000-000000008502';

insert into public.contacts (id, name, phone_e164, stage_id)
values (
  '00000000-0000-4000-8000-000000008528',
  'Alert Without Reply',
  '+15550108528',
  (select id from public.pipeline_stages where system_kind = 'new_lead')
);

insert into public.conversations (id, channel_id, contact_id)
values (
  '00000000-0000-4000-8000-000000008628',
  (select id from public.channels order by created_at limit 1),
  '00000000-0000-4000-8000-000000008528'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000008628',
      'negotiation',
      true,
      null,
      pg_catalog.now(),
      pg_catalog.now() - interval '1 minute'
    )
  $$,
  'sales handoff stores its response alert time'
);

select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-4000-8000-000000008528'
  ),
  '00000000-0000-0000-0000-000000008504'::uuid,
  'sales handoff assigns the alert contact to the active seller'
);

select is(
  public.process_handoff_alerts(pg_catalog.now()),
  1,
  'due response alert is processed'
);

select results_eq(
  $$
    select notification.user_id
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-4000-8000-000000008528'
      and notification.type = 'handoff_no_reply'
      and notification.body = 'Lead da IA sem resposta há 10 min'
    order by notification.user_id
  $$,
  $$
    values
      ('00000000-0000-0000-0000-000000008501'::uuid),
      ('00000000-0000-0000-0000-000000008502'::uuid),
      ('00000000-0000-0000-0000-000000008504'::uuid)
  $$,
  'no-reply alert reaches the active assignee and contacts.reassign profiles'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.contact_id = '00000000-0000-4000-8000-000000008528'
      and notification.type = 'handoff_no_reply'
      and notification.user_id = '00000000-0000-0000-0000-000000008503'
  ),
  0,
  'no-reply alert excludes profiles that are neither assignee nor contacts.reassign holders'
);

select is(
  public.process_handoff_alerts(pg_catalog.now()),
  0,
  'processed response alert cannot fire twice'
);

insert into public.contacts (id, name, phone_e164, stage_id)
values (
  '00000000-0000-4000-8000-000000008529',
  'Alert Replied',
  '+15550108529',
  (select id from public.pipeline_stages where system_kind = 'new_lead')
);

insert into public.conversations (id, channel_id, contact_id)
values (
  '00000000-0000-4000-8000-000000008629',
  (select id from public.channels order by created_at limit 1),
  '00000000-0000-4000-8000-000000008529'
);

select lives_ok(
  $$
    select *
    from public.handoff_contact(
      '00000000-0000-4000-8000-000000008629',
      'negotiation',
      true,
      null,
      pg_catalog.now(),
      pg_catalog.now() - interval '1 minute'
    )
  $$,
  'second sales handoff sets an alert that can be cleared by a reply'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status
)
values (
  '00000000-0000-4000-8000-000000008629',
  'out',
  'user',
  '00000000-0000-0000-0000-000000008503',
  'text',
  'Olá, estou cuidando deste contato.',
  'sent'
);

select is(
  (
    select contact.handoff_alert_at
    from public.contacts as contact
    where contact.id = '00000000-0000-4000-8000-000000008529'
  ),
  null::timestamptz,
  'a user message clears the pending handoff alert'
);

select is(
  public.process_handoff_alerts(pg_catalog.now()),
  0,
  'cleared response alert does not notify'
);

insert into public.notifications (
  id,
  user_id,
  type,
  title,
  body,
  available_at
)
values
  (
    '00000000-0000-0000-0000-000000008801',
    '00000000-0000-0000-0000-000000008503',
    'task_due',
    'T8.5 own unread one',
    '',
    default
  ),
  (
    '00000000-0000-0000-0000-000000008802',
    '00000000-0000-0000-0000-000000008503',
    'task_due',
    'T8.5 own unread two',
    '',
    default
  ),
  (
    '00000000-0000-0000-0000-000000008803',
    '00000000-0000-0000-0000-000000008504',
    'task_due',
    'T8.5 another user',
    '',
    default
  ),
  (
    '00000000-0000-0000-0000-000000008804',
    '00000000-0000-0000-0000-000000008503',
    'task_due',
    'T8.5 delayed notification',
    '',
    pg_catalog.now() + interval '1 hour'
  );

select ok(
  pg_catalog.has_table_privilege(
    'service_role',
    'public.notifications',
    'SELECT'
  )
  and pg_catalog.has_table_privilege(
    'service_role',
    'public.notifications',
    'INSERT'
  )
  and pg_catalog.has_table_privilege(
    'service_role',
    'public.notifications',
    'UPDATE'
  )
  and pg_catalog.has_table_privilege(
    'service_role',
    'public.notifications',
    'DELETE'
  ),
  'service_role has full notification table access'
);

select ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'public.ai_schedule_visit(uuid,timestamptz,uuid)',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'public.handoff_contact(uuid,text,boolean,text,timestamptz,timestamptz)',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'public.process_handoff_alerts(timestamptz)',
    'EXECUTE'
  )
  and pg_catalog.has_function_privilege(
    'service_role',
    'public.process_handoff_alerts(timestamptz)',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'public.pick_round_robin_seller()',
    'EXECUTE'
  ),
  'authenticated cannot execute AI visit, handoff, or round-robin functions'
);

select ok(
  pg_catalog.has_column_privilege(
    'authenticated',
    'public.notifications',
    'read_at',
    'UPDATE'
  )
  and not pg_catalog.has_column_privilege(
    'authenticated',
    'public.notifications',
    'title',
    'UPDATE'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.notifications',
    'INSERT'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.notifications',
    'DELETE'
  ),
  'authenticated can only update read_at and cannot insert or delete notifications'
);

select ok(
  not exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
      and not puballtables
  )
  or exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'notifications'
  ),
  'notifications are in the Supabase Realtime publication when available'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008503","role":"authenticated"}',
  true
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications
    where id in (
      '00000000-0000-0000-0000-000000008801',
      '00000000-0000-0000-0000-000000008802',
      '00000000-0000-0000-0000-000000008803',
      '00000000-0000-0000-0000-000000008804'
    )
  ),
  2,
  'notification select RLS only returns the current user rows'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications
    where id = '00000000-0000-0000-0000-000000008804'
  ),
  0,
  'notification select RLS hides rows until available_at'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications
    where user_id <> auth.uid()
  ),
  0,
  'notification select does not reveal other users'
);

select lives_ok(
  $$
    select public.mark_notifications_read(
      array['00000000-0000-0000-0000-000000008801'::uuid]
    )
  $$,
  'authenticated can mark selected own notifications read'
);

select ok(
  pg_temp.sqlstate_is(
    $$
      update public.notifications
      set title = 'not allowed'
      where id = '00000000-0000-0000-0000-000000008802'
    $$,
    '42501'
  ),
  'authenticated cannot update notification titles'
);

select ok(
  pg_temp.sqlstate_is(
    $$
      insert into public.notifications (user_id, type, title)
      values (
        '00000000-0000-0000-0000-000000008503',
        'task_due',
        'not allowed'
      )
    $$,
    '42501'
  ),
  'authenticated cannot insert notifications'
);

select lives_ok(
  $$select public.mark_notifications_read(null)$$,
  'mark_notifications_read with null marks all own unread rows'
);

select lives_ok(
  $$
    update public.notifications
    set read_at = pg_catalog.now()
    where id = '00000000-0000-0000-0000-000000008804'
  $$,
  'notification update RLS hides rows until available_at'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select ok(
  (
    select notification.read_at is not null
    from public.notifications as notification
    where notification.id = '00000000-0000-0000-0000-000000008801'
  )
  and (
    select notification.read_at is not null
    from public.notifications as notification
    where notification.id = '00000000-0000-0000-0000-000000008802'
  )
  and (
    select notification.read_at is null
    from public.notifications as notification
    where notification.id = '00000000-0000-0000-0000-000000008803'
  )
  and (
    select notification.read_at is null
    from public.notifications as notification
    where notification.id = '00000000-0000-0000-0000-000000008804'
  ),
  'mark_notifications_read only changes current-user notifications'
);

select * from finish();
rollback;
