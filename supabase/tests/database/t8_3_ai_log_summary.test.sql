begin;

select plan(8);

insert into public.roles (key, name_pt, is_system)
values ('ai_summary_viewer', 'Leitura do resumo de IA', false);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000009001',
    't8-ai-summary-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"T8 AI Summary Admin"}'
  ),
  (
    '00000000-0000-0000-0000-000000009002',
    't8-ai-summary-seller@example.test',
    '{"role":"ai_summary_viewer"}',
    '{"full_name":"T8 AI Summary Viewer"}'
  );

insert into public.ai_turns (
  id,
  mode,
  test_session_id,
  input,
  output,
  model,
  created_at
)
values
  (
    '00000000-0000-0000-0000-000000009101',
    'live',
    null,
    '{}'::jsonb,
    '{}'::jsonb,
    'gpt-4.1-mini',
    '2026-12-14 12:00:00+00'
  ),
  (
    '00000000-0000-0000-0000-000000009102',
    'test',
    '00000000-0000-0000-0000-000000009201',
    '{}'::jsonb,
    '{}'::jsonb,
    'gpt-4.1-mini',
    '2026-12-14 12:00:00+00'
  );

insert into public.ai_usage_events (
  purpose,
  mode,
  model,
  cost_usd,
  price_version,
  created_at
)
values
  ('reply', 'live', 'gpt-4.1-mini', 0.0001, 'test', '2026-12-14 12:00:00+00'),
  (
    'test_reply',
    'test',
    'gpt-4.1-mini',
    0.0002,
    'test',
    '2026-12-14 12:00:00+00'
  ),
  ('reply', 'live', 'gpt-4.1-mini', null, 'test', '2026-12-14 12:00:00+00');

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000009001","role":"authenticated"}',
  true
);

select is(
  (select live_turns from public.ai_log_summary('2026-12-01 00:00:00+00')),
  1::bigint,
  'admin sees live AI turns'
);
select is(
  (select test_turns from public.ai_log_summary('2026-12-01 00:00:00+00')),
  1::bigint,
  'admin sees test AI turns'
);
select is(
  (select cost_usd from public.ai_log_summary('2026-12-01 00:00:00+00')),
  0.0003::numeric,
  'admin sees summed usage cost'
);
select is(
  (
    select unpriced_calls
    from public.ai_log_summary('2026-12-01 00:00:00+00')
  ),
  1::bigint,
  'admin sees unpriced usage calls'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000009002","role":"authenticated"}',
  true
);

select is(
  (select live_turns from public.ai_log_summary('2026-12-01 00:00:00+00')),
  0::bigint,
  'profile without ai.configure sees no live AI turns'
);
select is(
  (select test_turns from public.ai_log_summary('2026-12-01 00:00:00+00')),
  0::bigint,
  'profile without ai.configure sees no test AI turns'
);
select is(
  (select cost_usd from public.ai_log_summary('2026-12-01 00:00:00+00')),
  0::numeric,
  'profile without ai.configure sees no usage cost'
);
select is(
  (
    select unpriced_calls
    from public.ai_log_summary('2026-12-01 00:00:00+00')
  ),
  0::bigint,
  'profile without ai.configure sees no unpriced calls'
);

select * from finish();
rollback;
