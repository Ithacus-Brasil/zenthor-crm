begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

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
    '00000000-0000-0000-0000-000000008091',
    't8-ai-logs-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"T8 AI Logs Admin"}'
  ),
  (
    '00000000-0000-0000-0000-000000008092',
    't8-ai-logs-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T8 AI Logs Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000008093',
    't8-ai-logs-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"T8 AI Logs Seller"}'
  );

insert into public.ai_turns (
  id,
  mode,
  test_session_id,
  input,
  output,
  model
)
values (
  '00000000-0000-0000-0000-000000008201',
  'test',
  '00000000-0000-0000-0000-000000008301',
  '{"messages":[]}',
  '{"messages":[]}',
  'gpt-4.1-mini'
);

insert into public.ai_usage_events (
  purpose,
  mode,
  model,
  input_tokens,
  cached_input_tokens,
  output_tokens,
  cost_usd,
  price_version,
  user_id
)
values (
  'test_reply',
  'test',
  'gpt-4.1-mini',
  100,
  0,
  20,
  0.000072,
  '2026-12-13',
  '00000000-0000-0000-0000-000000008091'
);

select ok(
  pg_catalog.has_table_privilege(
    'service_role',
    'public.ai_usage_events',
    'SELECT'
  )
  and pg_catalog.has_table_privilege(
    'service_role',
    'public.ai_usage_events',
    'INSERT'
  )
  and not pg_catalog.has_table_privilege(
    'service_role',
    'public.ai_usage_events',
    'UPDATE'
  )
  and not pg_catalog.has_table_privilege(
    'service_role',
    'public.ai_usage_events',
    'DELETE'
  ),
  'service_role can select and insert usage events but cannot update or delete'
);

select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_turns',
    'INSERT'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_turns',
    'UPDATE'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_turns',
    'DELETE'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_usage_events',
    'INSERT'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_usage_events',
    'UPDATE'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_usage_events',
    'DELETE'
  ),
  'authenticated users cannot write either AI log table directly'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008091","role":"authenticated"}',
  true
);

select is(
  (select count(*)::integer from public.ai_turns),
  1,
  'admin can read AI turns'
);

select is(
  (select count(*)::integer from public.ai_usage_events),
  1,
  'admin can read AI usage events'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008092","role":"authenticated"}',
  true
);

select is(
  (select count(*)::integer from public.ai_turns),
  0,
  'manager cannot read AI turns'
);

select is(
  (select count(*)::integer from public.ai_usage_events),
  0,
  'manager cannot read AI usage events'
);

select ok(
  pg_temp.sqlstate_is(
    $sql$insert into public.ai_usage_events (
      purpose, mode, model, price_version
    ) values ('reply', 'live', 'gpt-4.1-mini', '2026-12-13')$sql$,
    '42501'
  ),
  'manager cannot insert an AI usage event'
);

select ok(
  pg_temp.sqlstate_is(
    $sql$insert into public.ai_turns (
      mode, input, output, model
    ) values ('live', '{}'::jsonb, '{}'::jsonb, 'gpt-4.1-mini')$sql$,
    '42501'
  ),
  'manager cannot insert an AI turn'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008093","role":"authenticated"}',
  true
);

select is(
  (select count(*)::integer from public.ai_turns),
  0,
  'seller cannot read AI turns'
);

select is(
  (select count(*)::integer from public.ai_usage_events),
  0,
  'seller cannot read AI usage events'
);

select ok(
  pg_temp.sqlstate_is(
    $sql$insert into public.ai_turns (
      mode, input, output, model
    ) values ('live', '{}'::jsonb, '{}'::jsonb, 'gpt-4.1-mini')$sql$,
    '42501'
  ),
  'seller cannot insert an AI turn'
);

select ok(
  pg_temp.sqlstate_is(
    $sql$insert into public.ai_usage_events (
      purpose, mode, model, price_version
    ) values ('reply', 'live', 'gpt-4.1-mini', '2026-12-13')$sql$,
    '42501'
  ),
  'seller cannot insert an AI usage event'
);

reset role;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select lives_ok(
  $$insert into public.ai_turns (
    id,
    mode,
    input,
    output,
    model
  ) values (
    '00000000-0000-0000-0000-000000008202',
    'live',
    '{"messages":[]}',
    '{"messages":[]}',
    'gpt-4.1-mini'
  )$$,
  'service role can insert an AI turn'
);

select lives_ok(
  $$insert into public.ai_usage_events (
    purpose,
    mode,
    model,
    price_version
  ) values (
    'reply',
    'live',
    'gpt-4.1-mini',
    '2026-12-13'
  )$$,
  'service role can insert an AI usage event'
);

insert into public.channels (id, label)
values (
  '00000000-0000-0000-0000-000000008401',
  'T8 AI logs FK test'
);

insert into public.contacts (
  id,
  name,
  assignee_kind,
  assignee_user_id
)
values (
  '00000000-0000-0000-0000-000000008402',
  'T8 AI logs FK contact',
  'user',
  '00000000-0000-0000-0000-000000008093'
);

insert into public.conversations (
  id,
  channel_id,
  contact_id
)
values (
  '00000000-0000-0000-0000-000000008403',
  '00000000-0000-0000-0000-000000008401',
  '00000000-0000-0000-0000-000000008402'
);

insert into public.ai_turns (
  id,
  conversation_id,
  mode,
  input,
  output,
  model
)
values (
  '00000000-0000-0000-0000-000000008204',
  '00000000-0000-0000-0000-000000008403',
  'live',
  '{}'::jsonb,
  '{}'::jsonb,
  'gpt-4.1-mini'
);

insert into public.ai_usage_events (
  purpose,
  mode,
  model,
  price_version,
  conversation_id,
  ai_turn_id,
  user_id
)
values (
  'reply',
  'live',
  'gpt-4.1-mini',
  '2026-12-13',
  '00000000-0000-0000-0000-000000008403',
  '00000000-0000-0000-0000-000000008204',
  '00000000-0000-0000-0000-000000008093'
);

reset role;

delete from public.conversations
where id = '00000000-0000-0000-0000-000000008403';

select is(
  (
    select conversation_id
    from public.ai_turns
    where id = '00000000-0000-0000-0000-000000008204'
  ),
  null::uuid,
  'deleting a conversation clears the AI turn conversation reference'
);

select is(
  (
    select conversation_id
    from public.ai_usage_events
    order by id desc
    limit 1
  ),
  null::uuid,
  'deleting a conversation clears the usage event conversation reference'
);

delete from public.ai_turns
where id = '00000000-0000-0000-0000-000000008204';

select is(
  (
    select ai_turn_id
    from public.ai_usage_events
    order by id desc
    limit 1
  ),
  null::uuid,
  'deleting an AI turn clears the usage event turn reference'
);

delete from public.contacts
where id = '00000000-0000-0000-0000-000000008402';

delete from auth.users
where id = '00000000-0000-0000-0000-000000008093';

select is(
  (
    select user_id
    from public.ai_usage_events
    order by id desc
    limit 1
  ),
  null::uuid,
  'deleting a profile clears the usage event user reference'
);

select * from finish();
rollback;
