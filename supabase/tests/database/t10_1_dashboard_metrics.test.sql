begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create function pg_temp.t10_1_sqlstate_is(p_sql text, p_expected text)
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
    '00000000-0000-0000-0000-000000010101',
    't10-1-seller-a@example.test',
    '{"role":"seller"}',
    '{"full_name":"T10.1 Seller A"}'
  ),
  (
    '00000000-0000-0000-0000-000000010102',
    't10-1-seller-b@example.test',
    '{"role":"seller"}',
    '{"full_name":"T10.1 Seller B"}'
  ),
  (
    '00000000-0000-0000-0000-000000010103',
    't10-1-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T10.1 Manager"}'
  );

update public.store_settings
set timezone = 'America/Sao_Paulo'
where id = 1;

insert into public.source_details (id, source_type, label)
values (
  '00000000-0000-0000-0000-000000010501',
  'nets',
  'T10.1 Dashboard fixture'
);

insert into public.lost_reasons (id, label, position)
values (
  '00000000-0000-0000-0000-000000010701',
  'T10.1 Dashboard fixture loss',
  91
);

insert into public.products (id, brand, model, version, price, active)
values (
  '00000000-0000-0000-0000-000000010601',
  'T10.1 Dashboard fixture',
  'Metric model',
  'Test',
  100,
  true
);

insert into public.product_variants (id, product_id, color, quantity)
values (
  '00000000-0000-0000-0000-000000010602',
  '00000000-0000-0000-0000-000000010601',
  'Metric color',
  10
);

insert into public.channels (id, label)
values
  ('00000000-0000-0000-0000-000000010801', 'T10.1 Metrics sales channel'),
  ('00000000-0000-0000-0000-000000010802', 'T10.1 Metrics other channel');

set local role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010103","role":"authenticated"}',
  true
);
select set_config(
  'test.t10_1.manager_baseline',
  public.dashboard_metrics(date '2020-06-01', date '2020-06-30')::text,
  true
);
select set_config(
  'test.t10_1.manager_november_baseline',
  public.dashboard_metrics(date '2026-11-01', date '2026-11-30')::text,
  true
);
select set_config(
  'test.t10_1.manager_december_baseline',
  public.dashboard_metrics(date '2026-12-01', date '2026-12-31')::text,
  true
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010101","role":"authenticated"}',
  true
);
select set_config(
  'test.t10_1.seller_baseline',
  public.dashboard_metrics(date '2020-06-01', date '2020-06-30')::text,
  true
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  source_type,
  source_detail_id,
  model_interest_id,
  lost_reason_id,
  lost_at,
  qualification_incomplete,
  first_inbound_at,
  first_response_at,
  last_inbound_at,
  handoff_at,
  created_at
)
values
  (
    '00000000-0000-0000-0000-000000010201',
    'T10.1 Response 60',
    '+1555010201',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    'nets',
    '00000000-0000-0000-0000-000000010501',
    null,
    null,
    null,
    false,
    timestamp '2020-06-05 09:00:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-05 09:01:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-05 09:00:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-05 09:10:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-02 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010202',
    'T10.1 Response 120',
    '+1555010202',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    'nets',
    '00000000-0000-0000-0000-000000010501',
    null,
    null,
    null,
    false,
    timestamp '2020-06-06 09:00:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-06 09:02:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-06 09:00:00' at time zone 'America/Sao_Paulo',
    null,
    timestamp '2020-06-03 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010203',
    'T10.1 Response 600',
    '+1555010203',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    'nets',
    '00000000-0000-0000-0000-000000010501',
    null,
    null,
    null,
    false,
    timestamp '2020-06-07 09:00:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-07 09:10:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-07 09:00:00' at time zone 'America/Sao_Paulo',
    null,
    timestamp '2020-06-04 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010204',
    'T10.1 No source',
    '+1555010204',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    null,
    null,
    null,
    timestamp '2020-06-05 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010205',
    'T10.1 Unassigned',
    '+1555010205',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'none',
    null,
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    null,
    null,
    null,
    timestamp '2020-06-05 13:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010206',
    'T10.1 Seller B',
    '+1555010206',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010102',
    'nets',
    '00000000-0000-0000-0000-000000010501',
    null,
    null,
    null,
    false,
    null,
    null,
    null,
    null,
    timestamp '2020-06-06 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010207',
    'T10.1 Other only',
    '+1555010207',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    null,
    null,
    null,
    timestamp '2020-06-07 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010208',
    'T10.1 Both inboxes',
    '+1555010208',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    null,
    null,
    null,
    timestamp '2020-06-08 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010209',
    'T10.1 Currently lost',
    '+1555010209',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    'nets',
    '00000000-0000-0000-0000-000000010501',
    '00000000-0000-0000-0000-000000010601',
    '00000000-0000-0000-0000-000000010701',
    timestamp '2020-06-12 12:00:00' at time zone 'America/Sao_Paulo',
    false,
    null,
    null,
    null,
    null,
    timestamp '2020-06-09 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010210',
    'T10.1 No longer lost',
    '+1555010210',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    null,
    null,
    '00000000-0000-0000-0000-000000010601',
    '00000000-0000-0000-0000-000000010701',
    timestamp '2020-06-13 12:00:00' at time zone 'America/Sao_Paulo',
    false,
    null,
    null,
    null,
    null,
    timestamp '2020-06-10 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010211',
    'T10.1 AI handoff',
    '+1555010211',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    null,
    null,
    null,
    null,
    null,
    true,
    timestamp '2020-06-10 10:00:00' at time zone 'America/Sao_Paulo',
    null,
    timestamp '2020-06-10 10:00:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-10 10:20:00' at time zone 'America/Sao_Paulo',
    timestamp '2020-06-10 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010212',
    'T10.1 Previous range',
    '+1555010212',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    null,
    null,
    null,
    null,
    null,
    false,
    null,
    null,
    null,
    null,
    timestamp '2020-05-31 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010213',
    'T10.1 São Paulo boundary',
    '+1555010213',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    'nets',
    '00000000-0000-0000-0000-000000010501',
    null,
    null,
    null,
    false,
    null,
    null,
    null,
    null,
    '2026-12-01 02:00:00+00'
  );

insert into public.conversations (id, channel_id, contact_id, inbox)
values
  (
    '00000000-0000-0000-0000-000000010901',
    '00000000-0000-0000-0000-000000010802',
    '00000000-0000-0000-0000-000000010207',
    'other'
  ),
  (
    '00000000-0000-0000-0000-000000010902',
    '00000000-0000-0000-0000-000000010801',
    '00000000-0000-0000-0000-000000010208',
    'sales'
  ),
  (
    '00000000-0000-0000-0000-000000010903',
    '00000000-0000-0000-0000-000000010802',
    '00000000-0000-0000-0000-000000010208',
    'other'
  ),
  (
    '00000000-0000-0000-0000-000000010904',
    '00000000-0000-0000-0000-000000010801',
    '00000000-0000-0000-0000-000000010203',
    'sales'
  ),
  (
    '00000000-0000-0000-0000-000000010905',
    '00000000-0000-0000-0000-000000010801',
    '00000000-0000-0000-0000-000000010206',
    'sales'
  );

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  status,
  type,
  body,
  wa_timestamp
)
values
  (
    '00000000-0000-0000-0000-000000010921',
    '00000000-0000-0000-0000-000000010904',
    'in',
    'contact',
    'received',
    'text',
    'T10.1 November inbound',
    timestamp '2026-11-15 10:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010922',
    '00000000-0000-0000-0000-000000010904',
    'in',
    'contact',
    'received',
    'text',
    'T10.1 December inbound',
    timestamp '2026-12-10 11:00:00' at time zone 'America/Sao_Paulo'
  );

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  status,
  type,
  body,
  imported,
  wa_timestamp,
  created_at
)
values (
  '00000000-0000-0000-0000-000000010923',
  '00000000-0000-0000-0000-000000010905',
  'in',
  'contact',
  'received',
  'text',
  'T10.1 imported November inbound',
  true,
  timestamp '2026-11-20 10:00:00' at time zone 'America/Sao_Paulo',
  pg_catalog.now()
);

insert into public.activities (
  contact_id,
  type,
  payload,
  actor_kind,
  created_at
)
values
  (
    '00000000-0000-0000-0000-000000010202',
    'stage_changed',
    pg_catalog.jsonb_build_object(
      'to_stage_id',
      (select id from public.pipeline_stages where system_kind = 'negotiating')
    ),
    'system',
    timestamp '2020-06-16 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010203',
    'stage_changed',
    pg_catalog.jsonb_build_object(
      'to_stage_id',
      (select id from public.pipeline_stages where system_kind = 'qualified')
    ),
    'system',
    timestamp '2020-06-17 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010211',
    'stage_changed',
    pg_catalog.jsonb_build_object(
      'to_stage_id',
      (select id from public.pipeline_stages where system_kind = 'ai_handling')
    ),
    'ai',
    timestamp '2020-06-18 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010201',
    'ai_handoff',
    '{}'::jsonb,
    'ai',
    timestamp '2020-06-05 09:10:00' at time zone 'America/Sao_Paulo'
  );

insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at,
  status,
  created_by_kind,
  created_at
)
values
  (
    '00000000-0000-0000-0000-000000010301',
    '00000000-0000-0000-0000-000000010201',
    '00000000-0000-0000-0000-000000010101',
    timestamp '2020-06-10 11:00:00' at time zone 'America/Sao_Paulo',
    'attended',
    'user',
    timestamp '2020-06-09 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010302',
    '00000000-0000-0000-0000-000000010202',
    '00000000-0000-0000-0000-000000010101',
    timestamp '2020-06-15 12:00:00' at time zone 'America/Sao_Paulo',
    'no_show',
    'user',
    timestamp '2020-06-14 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010303',
    '00000000-0000-0000-0000-000000010203',
    '00000000-0000-0000-0000-000000010101',
    timestamp '2020-06-20 12:00:00' at time zone 'America/Sao_Paulo',
    'rescheduled',
    'user',
    timestamp '2020-06-05 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010304',
    '00000000-0000-0000-0000-000000010203',
    '00000000-0000-0000-0000-000000010101',
    timestamp '2020-06-21 12:00:00' at time zone 'America/Sao_Paulo',
    'scheduled',
    'user',
    timestamp '2020-06-05 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010305',
    '00000000-0000-0000-0000-000000010211',
    '00000000-0000-0000-0000-000000010101',
    timestamp '2020-06-25 12:00:00' at time zone 'America/Sao_Paulo',
    'scheduled',
    'ai',
    timestamp '2020-06-24 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010306',
    '00000000-0000-0000-0000-000000010204',
    '00000000-0000-0000-0000-000000010101',
    timestamp '2026-11-15 15:00:00' at time zone 'America/Sao_Paulo',
    'attended',
    'user',
    timestamp '2026-11-15 14:00:00' at time zone 'America/Sao_Paulo'
  );

update public.visits
set rescheduled_to = '00000000-0000-0000-0000-000000010304'
where id = '00000000-0000-0000-0000-000000010303';

insert into public.sales (
  id,
  contact_id,
  product_id,
  variant_id,
  value,
  seller_id,
  sold_at,
  payment_method
)
values
  (
    '00000000-0000-0000-0000-000000010401',
    '00000000-0000-0000-0000-000000010201',
    '00000000-0000-0000-0000-000000010601',
    '00000000-0000-0000-0000-000000010602',
    100,
    '00000000-0000-0000-0000-000000010101',
    timestamp '2020-06-20 10:00:00' at time zone 'America/Sao_Paulo',
    'cash'
  ),
  (
    '00000000-0000-0000-0000-000000010402',
    '00000000-0000-0000-0000-000000010208',
    '00000000-0000-0000-0000-000000010601',
    '00000000-0000-0000-0000-000000010602',
    150,
    '00000000-0000-0000-0000-000000010102',
    timestamp '2020-06-22 10:00:00' at time zone 'America/Sao_Paulo',
    'cash'
  ),
  (
    '00000000-0000-0000-0000-000000010403',
    '00000000-0000-0000-0000-000000010202',
    '00000000-0000-0000-0000-000000010601',
    '00000000-0000-0000-0000-000000010602',
    50,
    '00000000-0000-0000-0000-000000010101',
    timestamp '2020-06-23 10:00:00' at time zone 'America/Sao_Paulo',
    'cash'
  ),
  (
    '00000000-0000-0000-0000-000000010404',
    '00000000-0000-0000-0000-000000010204',
    '00000000-0000-0000-0000-000000010601',
    '00000000-0000-0000-0000-000000010602',
    200,
    '00000000-0000-0000-0000-000000010101',
    timestamp '2026-11-15 12:00:00' at time zone 'America/Sao_Paulo',
    'cash'
  );

update public.sales
set reverted_at = timestamp '2020-06-24 10:00:00'
  at time zone 'America/Sao_Paulo'
where id = '00000000-0000-0000-0000-000000010403';

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010103","role":"authenticated"}',
  true
);

select has_table('public', 'monthly_targets', 'monthly targets table exists');
select has_function(
  'public',
  'dashboard_metrics',
  array['date', 'date', 'boolean'],
  'dashboard metrics function exists'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.dashboard_metrics(date,date,boolean)',
    'EXECUTE'
  ),
  'authenticated users can execute dashboard metrics'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.dashboard_metrics(date,date,boolean)',
    'EXECUTE'
  ),
  'anonymous users cannot execute dashboard metrics'
);
select ok(
  not has_table_privilege(
    'authenticated',
    'public.monthly_targets',
    'DELETE'
  ),
  'authenticated users cannot delete monthly targets'
);
select ok(
  pg_temp.t10_1_sqlstate_is(
    'select public.dashboard_metrics(null::date, date ''2020-06-30'')',
    '22023'
  ),
  'dashboard metrics rejects null dates'
);
select ok(
  pg_temp.t10_1_sqlstate_is(
    'select public.dashboard_metrics(date ''2020-06-30'', date ''2020-06-01'')',
    '22023'
  ),
  'dashboard metrics rejects a reversed range'
);
select ok(
  pg_temp.t10_1_sqlstate_is(
    'select public.dashboard_metrics(date ''2020-01-01'', date ''2021-01-01'')',
    '22023'
  ),
  'dashboard metrics rejects a range longer than 366 days'
);

select lives_ok(
  $$
    insert into public.monthly_targets (month, sales_target, revenue_target)
    values (date '2020-06-01', 12, 300.50)
  $$,
  'a manager can create a monthly target'
);

select set_config(
  'test.t10_1.manager_metrics',
  public.dashboard_metrics(date '2020-06-01', date '2020-06-30')::text,
  true
);
select is(
  current_setting('test.t10_1.manager_metrics')::jsonb -> 'range' ->> 'from',
  '2020-06-01',
  'range dates are returned as ISO calendar dates'
);
select set_config(
  'test.t10_1.manager_november_metrics',
  public.dashboard_metrics(date '2026-11-01', date '2026-11-30')::text,
  true
);
select is(
  (
    select contact.last_inbound_at
    from public.contacts as contact
    where contact.id = '00000000-0000-0000-0000-000000010203'
  ),
  timestamp '2026-12-10 11:00:00' at time zone 'America/Sao_Paulo',
  'fixture latest inbound is in December'
);
select is(
  coalesce(
    (
      select (seller.value ->> 'active_conversations')::integer
      from pg_catalog.jsonb_array_elements(
        current_setting('test.t10_1.manager_november_metrics')::jsonb -> 'sellers'
      ) as seller(value)
      where seller.value ->> 'user_id'
        = '00000000-0000-0000-0000-000000010101'
    ),
    0
  ) - coalesce(
    (
      select (seller.value ->> 'active_conversations')::integer
      from pg_catalog.jsonb_array_elements(
        current_setting('test.t10_1.manager_november_baseline')::jsonb -> 'sellers'
      ) as seller(value)
      where seller.value ->> 'user_id'
        = '00000000-0000-0000-0000-000000010101'
    ),
    0
  ),
  1,
  'a November inbound counts in November even when a December inbound is newer'
);
select is(
  (
    (current_setting('test.t10_1.manager_november_metrics')::jsonb -> 'visit_to_sale' ->> 'won')::integer
    - (current_setting('test.t10_1.manager_november_baseline')::jsonb -> 'visit_to_sale' ->> 'won')::integer
  ),
  1,
  'visit-to-sale counts a noon sale on the same local day as a 15:00 visit'
);
select is(
  (
    (current_setting('test.t10_1.manager_november_metrics')::jsonb -> 'visit_to_sale' -> 'last_90_days' ->> 'won')::integer
    - (current_setting('test.t10_1.manager_november_baseline')::jsonb -> 'visit_to_sale' -> 'last_90_days' ->> 'won')::integer
  ),
  1,
  '90-day visit-to-sale uses local calendar dates for same-day sales'
);
select set_config(
  'test.t10_1.manager_december_metrics',
  public.dashboard_metrics(date '2026-12-01', date '2026-12-31')::text,
  true
);
select is(
  coalesce(
    (
      select (seller.value ->> 'active_conversations')::integer
      from pg_catalog.jsonb_array_elements(
        current_setting('test.t10_1.manager_november_metrics')::jsonb -> 'sellers'
      ) as seller(value)
      where seller.value ->> 'user_id'
        = '00000000-0000-0000-0000-000000010102'
    ),
    0
  ) - coalesce(
    (
      select (seller.value ->> 'active_conversations')::integer
      from pg_catalog.jsonb_array_elements(
        current_setting('test.t10_1.manager_november_baseline')::jsonb -> 'sellers'
      ) as seller(value)
      where seller.value ->> 'user_id'
        = '00000000-0000-0000-0000-000000010102'
    ),
    0
  ),
  1,
  'an imported November inbound counts in its message-time range'
);
select is(
  coalesce(
    (
      select (seller.value ->> 'active_conversations')::integer
      from pg_catalog.jsonb_array_elements(
        current_setting('test.t10_1.manager_december_metrics')::jsonb -> 'sellers'
      ) as seller(value)
      where seller.value ->> 'user_id'
        = '00000000-0000-0000-0000-000000010102'
    ),
    0
  ) - coalesce(
    (
      select (seller.value ->> 'active_conversations')::integer
      from pg_catalog.jsonb_array_elements(
        current_setting('test.t10_1.manager_december_baseline')::jsonb -> 'sellers'
      ) as seller(value)
      where seller.value ->> 'user_id'
        = '00000000-0000-0000-0000-000000010102'
    ),
    0
  ),
  0,
  'an imported November inbound does not count in December'
);

select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'leads' ->> 'count')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'leads' ->> 'count')::integer
  ),
  10,
  'manager lead count includes the both-inboxes contact and excludes the other-only contact'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'leads' ->> 'previous_count')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'leads' ->> 'previous_count')::integer
  ),
  1,
  'previous lead count covers the same number of days immediately before the range'
);
select is(
  (
    select (bucket.value ->> 'count')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.manager_metrics')::jsonb -> 'leads_by_source'
    ) as bucket(value)
    where bucket.value ->> 'source_detail_id'
      = '00000000-0000-0000-0000-000000010501'
  ),
  5,
  'leads by source group the fixture source detail'
);
select is(
  coalesce(
    (
      select (bucket.value ->> 'count')::integer
      from pg_catalog.jsonb_array_elements(
        current_setting('test.t10_1.manager_metrics')::jsonb -> 'leads_by_source'
      ) as bucket(value)
      where bucket.value -> 'source_type' = 'null'::jsonb
        and bucket.value -> 'source_detail_id' = 'null'::jsonb
    ),
    0
  ) - coalesce(
    (
      select (bucket.value ->> 'count')::integer
      from pg_catalog.jsonb_array_elements(
        current_setting('test.t10_1.manager_baseline')::jsonb -> 'leads_by_source'
      ) as bucket(value)
      where bucket.value -> 'source_type' = 'null'::jsonb
        and bucket.value -> 'source_detail_id' = 'null'::jsonb
    ),
    0
  ),
  5,
  'leads by source include one null-type and null-detail bucket'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'first_response' ->> 'count')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'first_response' ->> 'count')::integer
  ),
  3,
  'first response includes leads whose first inbound was in range'
);
select is(
  (current_setting('test.t10_1.manager_metrics')::jsonb -> 'first_response' ->> 'median_seconds')::integer,
  120,
  'first response median uses percentile_cont and rounds to whole seconds'
);
select is(
  (current_setting('test.t10_1.manager_metrics')::jsonb -> 'first_response' ->> 'avg_seconds')::integer,
  260,
  'first response average rounds to whole seconds'
);

select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'funnel' ->> 'leads')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'funnel' ->> 'leads')::integer
  ),
  10,
  'funnel cohort is leads created in range'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'funnel' ->> 'qualified')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'funnel' ->> 'qualified')::integer
  ),
  4,
  'funnel qualification includes handoffs and qualifying stage activity'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'funnel' ->> 'visit_scheduled')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'funnel' ->> 'visit_scheduled')::integer
  ),
  5,
  'funnel visit-scheduled step includes contacts with any visit row'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'funnel' ->> 'attended')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'funnel' ->> 'attended')::integer
  ),
  2,
  'funnel attended step includes contacts with an attended visit'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'funnel' ->> 'won')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'funnel' ->> 'won')::integer
  ),
  3,
  'funnel won step includes contacts with valid sales'
);

select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'visits' ->> 'scheduled')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'visits' ->> 'scheduled')::integer
  ),
  4,
  'scheduled visits count distinct contacts across the reschedule chain'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'visits' ->> 'attended')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'visits' ->> 'attended')::integer
  ),
  1,
  'attended visits use starts_at and final status'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'visits' ->> 'no_show')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'visits' ->> 'no_show')::integer
  ),
  1,
  'no-show visits use starts_at and final status'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'sales' ->> 'count')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'sales' ->> 'count')::integer
  ),
  2,
  'reverted sales are excluded'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'sales' ->> 'revenue')::numeric
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'sales' ->> 'revenue')::numeric
  ),
  250::numeric,
  'revenue sums valid sales only'
);
select is(
  (current_setting('test.t10_1.manager_metrics')::jsonb -> 'target' ->> 'sales_target')::integer,
  12,
  'target is looked up by the month of p_to'
);
select is(
  (current_setting('test.t10_1.manager_metrics')::jsonb -> 'target' ->> 'revenue_target')::numeric,
  300.50::numeric,
  'target includes the monthly revenue target'
);
select is(
  (
    public.dashboard_metrics(date '2035-01-01', date '2035-01-31')
      -> 'target' ->> 'sales_target'
  ),
  null::text,
  'target values are null when the month has no target row'
);
select is(
  (
    public.dashboard_metrics(date '2035-01-01', date '2035-01-31')
      -> 'sales' ->> 'count'
  )::integer,
  0,
  'sales counts are zero when no valid sales are in range'
);
select is(
  (
    public.dashboard_metrics(date '2035-01-01', date '2035-01-31')
      -> 'sales' ->> 'revenue'
  )::numeric,
  0::numeric,
  'sales revenue defaults to zero'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'visit_to_sale' ->> 'attended')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'visit_to_sale' ->> 'attended')::integer
  ),
  1,
  'visit-to-sale counts distinct attended contacts'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'visit_to_sale' ->> 'won')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'visit_to_sale' ->> 'won')::integer
  ),
  1,
  'visit-to-sale requires a valid sale after the attended visit'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'visit_to_sale' -> 'last_90_days' ->> 'won')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'visit_to_sale' -> 'last_90_days' ->> 'won')::integer
  ),
  1,
  '90-day visit-to-sale uses the same sale-after-visit definition'
);

select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'forecast_base' -> 'current' ->> 'leads')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'forecast_base' -> 'current' ->> 'leads')::integer
  ),
  10,
  'forecast current leads use the lead count'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'forecast_base' -> 'current' ->> 'visits')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'forecast_base' -> 'current' ->> 'visits')::integer
  ),
  4,
  'forecast current visits use the scheduled-visit definition'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'forecast_base' -> 'current' ->> 'negotiations')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'forecast_base' -> 'current' ->> 'negotiations')::integer
  ),
  1,
  'forecast negotiations count distinct leads with a negotiating stage activity'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'forecast_base' -> 'current' ->> 'sales')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'forecast_base' -> 'current' ->> 'sales')::integer
  ),
  2,
  'forecast current sales exclude reverted sales'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'forecast_base' -> 'last_90_days' ->> 'leads')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'forecast_base' -> 'last_90_days' ->> 'leads')::integer
  ),
  11,
  'forecast last 90 days use the window ending at range end'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'forecast_base' -> 'last_90_days' ->> 'negotiations')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'forecast_base' -> 'last_90_days' ->> 'negotiations')::integer
  ),
  1,
  'forecast 90-day negotiations use activity timestamps'
);

select is(
  (
    select (loss.value ->> 'count')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.manager_metrics')::jsonb -> 'losses_by_reason'
    ) as loss(value)
    where loss.value ->> 'lost_reason_id'
      = '00000000-0000-0000-0000-000000010701'
  ),
  1,
  'losses by reason include only contacts currently in the lost stage'
);
select is(
  (
    select (loss.value ->> 'count')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.manager_metrics')::jsonb -> 'losses_by_model'
    ) as loss(value)
    where loss.value ->> 'product_id'
      = '00000000-0000-0000-0000-000000010601'
  ),
  1,
  'losses by model use the same currently-lost contact set'
);
select is(
  (
    select (seller.value ->> 'user_id')::uuid
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.manager_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id'
      = '00000000-0000-0000-0000-000000010101'
  ),
  '00000000-0000-0000-0000-000000010101'::uuid,
  'manager results include the fixture seller row'
);
select is(
  (
    select (seller.value ->> 'leads')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.manager_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id'
      = '00000000-0000-0000-0000-000000010101'
  ),
  8,
  'manager seller metrics count assigned leads'
);
select is(
  (
    select (seller.value ->> 'active_conversations')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.manager_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id'
      = '00000000-0000-0000-0000-000000010101'
  ),
  0,
  'seller active conversations require inbound message history in range'
);
select is(
  (
    select (seller.value ->> 'user_id')::uuid
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.manager_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id'
      = '00000000-0000-0000-0000-000000010102'
  ),
  '00000000-0000-0000-0000-000000010102'::uuid,
  'manager includes the other active fixture seller with nonzero metrics'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'ai' ->> 'handled')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'ai' ->> 'handled')::integer
  ),
  2,
  'AI handled includes ai-handling stage activity and ai_handoff activity'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'ai' ->> 'handed_off')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'ai' ->> 'handed_off')::integer
  ),
  2,
  'AI handed-off count uses cohort handoff_at'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'ai' ->> 'qualified')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'ai' ->> 'qualified')::integer
  ),
  1,
  'AI qualified excludes incomplete handoffs'
);
select is(
  (
    (current_setting('test.t10_1.manager_metrics')::jsonb -> 'ai' ->> 'visits')::integer
    - (current_setting('test.t10_1.manager_baseline')::jsonb -> 'ai' ->> 'visits')::integer
  ),
  1,
  'AI visits count distinct AI-created visit contacts'
);
select is(
  (current_setting('test.t10_1.manager_metrics')::jsonb -> 'ai' ->> 'median_seconds_to_handoff')::integer,
  900,
  'AI median handoff duration uses handoff_at minus first_inbound_at'
);

select is(
  (
    (current_setting('test.t10_1.manager_november_metrics')::jsonb -> 'leads' ->> 'count')::integer
    - (current_setting('test.t10_1.manager_november_baseline')::jsonb -> 'leads' ->> 'count')::integer
  ),
  1,
  '2026-12-01 02:00Z is included in November in the São Paulo timezone'
);
select is(
  (
    select (bucket.value ->> 'count')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.manager_november_metrics')::jsonb -> 'leads_by_source'
    ) as bucket(value)
    where bucket.value ->> 'source_detail_id'
      = '00000000-0000-0000-0000-000000010501'
  ),
  1,
  'the São Paulo boundary contact is grouped into November source metrics'
);
select is(
  (
    (current_setting('test.t10_1.manager_december_metrics')::jsonb -> 'leads' ->> 'count')::integer
    - (current_setting('test.t10_1.manager_december_baseline')::jsonb -> 'leads' ->> 'count')::integer
  ),
  0,
  'the São Paulo boundary contact is not counted in December'
);
select is(
  coalesce(
    (
      select (bucket.value ->> 'count')::integer
      from pg_catalog.jsonb_array_elements(
        current_setting('test.t10_1.manager_december_metrics')::jsonb -> 'leads_by_source'
      ) as bucket(value)
      where bucket.value ->> 'source_detail_id'
        = '00000000-0000-0000-0000-000000010501'
    ),
    0
  ),
  0,
  'the São Paulo boundary contact is absent from December source metrics'
);

select is(
  (current_setting('test.t10_1.manager_metrics')::jsonb ->> 'scoped'),
  'false',
  'manager dashboard metrics are unscoped'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010101","role":"authenticated"}',
  true
);
select set_config(
  'test.t10_1.seller_metrics',
  public.dashboard_metrics(date '2020-06-01', date '2020-06-30')::text,
  true
);

select is(
  (current_setting('test.t10_1.seller_metrics')::jsonb ->> 'scoped'),
  'true',
  'seller dashboard metrics are scoped'
);
select is(
  (current_setting('test.t10_1.seller_metrics')::jsonb -> 'ai')::text,
  'null',
  'AI metrics are null for scoped callers'
);
select is(
  (
    (current_setting('test.t10_1.seller_metrics')::jsonb -> 'leads' ->> 'count')::integer
    - (current_setting('test.t10_1.seller_baseline')::jsonb -> 'leads' ->> 'count')::integer
  ),
  8,
  'seller lead metrics exclude unassigned and other-seller contacts'
);
select is(
  (
    (current_setting('test.t10_1.seller_metrics')::jsonb -> 'leads' ->> 'previous_count')::integer
    - (current_setting('test.t10_1.seller_baseline')::jsonb -> 'leads' ->> 'previous_count')::integer
  ),
  1,
  'seller previous leads use the seller-assigned contacts'
);
select is(
  (
    (current_setting('test.t10_1.seller_metrics')::jsonb -> 'sales' ->> 'count')::integer
    - (current_setting('test.t10_1.seller_baseline')::jsonb -> 'sales' ->> 'count')::integer
  ),
  1,
  'seller sales exclude a sale attributed to another seller'
);
select is(
  (
    (current_setting('test.t10_1.seller_metrics')::jsonb -> 'sales' ->> 'revenue')::numeric
    - (current_setting('test.t10_1.seller_baseline')::jsonb -> 'sales' ->> 'revenue')::numeric
  ),
  100::numeric,
  'seller revenue excludes sales attributed to another seller'
);
select is(
  (current_setting('test.t10_1.seller_metrics')::jsonb -> 'funnel' ->> 'won')::integer,
  2,
  'seller funnel sales use seller scope'
);
select is(
  pg_catalog.jsonb_array_length(
    current_setting('test.t10_1.seller_metrics')::jsonb -> 'sellers'
  ),
  1,
  'scoped sellers receive only their own nonzero seller row'
);
select is(
  (current_setting('test.t10_1.seller_metrics')::jsonb -> 'sellers' -> 0 ->> 'user_id')::uuid,
  '00000000-0000-0000-0000-000000010101'::uuid,
  'scoped seller row belongs to the caller'
);
select is(
  (current_setting('test.t10_1.seller_metrics')::jsonb -> 'sellers' -> 0 ->> 'leads')::integer,
  8,
  'scoped seller row uses the assigned lead count'
);
select is(
  (
    select (bucket.value ->> 'count')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.seller_metrics')::jsonb -> 'leads_by_source'
    ) as bucket(value)
    where bucket.value ->> 'source_detail_id'
      = '00000000-0000-0000-0000-000000010501'
  ),
  4,
  'seller source groups contain only assigned leads'
);

select is(
  (select pg_catalog.count(*) from public.monthly_targets where month = date '2020-06-01'),
  1::bigint,
  'active sellers can read monthly targets'
);
select ok(
  not public.has_permission('targets.edit'),
  'seller does not have targets.edit'
);
select ok(
  pg_temp.t10_1_sqlstate_is(
    'insert into public.monthly_targets (month, sales_target) values (date ''2020-07-01'', 1)',
    '42501'
  ),
  'seller cannot insert monthly targets'
);
with updated as (
  update public.monthly_targets
  set sales_target = 99
  where month = date '2020-06-01'
  returning id
)
select is(
  (select pg_catalog.count(*) from updated),
  0::bigint,
  'seller cannot update monthly targets'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010103","role":"authenticated"}',
  true
);
select ok(
  public.has_permission('targets.edit'),
  'manager has targets.edit'
);
with updated as (
  update public.monthly_targets
  set sales_target = 15,
      revenue_target = 350.00
  where month = date '2020-06-01'
  returning id
)
select is(
  (select pg_catalog.count(*) from updated),
  1::bigint,
  'manager can update monthly targets'
);
select is(
  (
    select updated_by
    from public.monthly_targets
    where month = date '2020-06-01'
  ),
  '00000000-0000-0000-0000-000000010103'::uuid,
  'monthly targets default updated_by to the authenticated manager'
);
select ok(
  pg_temp.t10_1_sqlstate_is(
    'insert into public.monthly_targets (month, sales_target) values (date ''2020-06-02'', 1)',
    '23514'
  ),
  'monthly target month must be the first day'
);
select ok(
  pg_temp.t10_1_sqlstate_is(
    'insert into public.monthly_targets (month, sales_target) values (date ''2020-07-01'', -1)',
    '23514'
  ),
  'monthly target sales target cannot be negative'
);
select ok(
  pg_temp.t10_1_sqlstate_is(
    'insert into public.monthly_targets (month, sales_target, revenue_target) values (date ''2020-08-01'', 1, -0.01)',
    '23514'
  ),
  'monthly target revenue cannot be negative'
);
select is(
  (
    public.dashboard_metrics(date '2020-06-01', date '2020-06-30')
      -> 'target' ->> 'sales_target'
  )::integer,
  15,
  'updated monthly target is returned by dashboard metrics'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  qualification_incomplete,
  handoff_at,
  created_at
)
values
  (
    '00000000-0000-0000-0000-000000010901',
    'T10.1 Qualified seller lead',
    '+1555010901',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    false,
    timestamp '2040-06-11 12:00:00' at time zone 'America/Sao_Paulo',
    timestamp '2040-06-05 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010902',
    'T10.1 Incomplete seller lead',
    '+1555010902',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    true,
    timestamp '2040-06-12 12:00:00' at time zone 'America/Sao_Paulo',
    timestamp '2040-06-06 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000010903',
    'T10.1 Not handed off seller lead',
    '+1555010903',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    'user',
    '00000000-0000-0000-0000-000000010101',
    false,
    null,
    timestamp '2040-06-07 12:00:00' at time zone 'America/Sao_Paulo'
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010103","role":"authenticated"}',
  true
);
select is(
  (
    public.dashboard_metrics(date '2040-06-01', date '2040-06-30')
      -> 'sellers' -> 0 ->> 'leads'
  )::integer,
  3,
  'seller metric cohort includes the three fixture leads'
);
select is(
  (
    public.dashboard_metrics(date '2040-06-01', date '2040-06-30')
      -> 'sellers' -> 0 ->> 'qualified'
  )::integer,
  1,
  'unscoped seller qualified count requires a complete AI handoff'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010101","role":"authenticated"}',
  true
);
select is(
  public.dashboard_metrics(date '2040-06-01', date '2040-06-30')->>'scoped',
  'true',
  'seller dashboard remains scoped'
);
select is(
  (
    public.dashboard_metrics(date '2040-06-01', date '2040-06-30')
      -> 'sellers' -> 0 ->> 'qualified'
  )::integer,
  1,
  'scoped seller qualified count matches the unscoped seller row'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select is(
  (
    select pg_catalog.count(*)
    from public.audit_log as audit
    where audit.table_name = 'monthly_targets'
      and audit.record_id = (
        select target.id::text
        from public.monthly_targets as target
        where target.month = date '2020-06-01'
      )
      and audit.action = 'update'
  ),
  1::bigint,
  'monthly target updates create an audit_log row'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010103","role":"authenticated"}',
  true
);
set local role authenticated;
select set_config(
  'test.t10_1.qualification_baseline',
  public.dashboard_metrics(date '2045-06-01', date '2045-06-30')::text,
  true
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  stage_entered_at,
  assignee_kind,
  assignee_user_id,
  created_at
)
values
  (
    '00000000-0000-0000-0000-000000011101',
    'T10.1 Qualification lead one',
    '+1555011101',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    timestamp '2045-06-02 12:00:00' at time zone 'America/Sao_Paulo',
    'user',
    '00000000-0000-0000-0000-000000010101',
    timestamp '2045-06-02 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000011102',
    'T10.1 Qualification lead two',
    '+1555011102',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    timestamp '2045-06-03 12:00:00' at time zone 'America/Sao_Paulo',
    'user',
    '00000000-0000-0000-0000-000000010102',
    timestamp '2045-06-03 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000011103',
    'T10.1 Qualification lead three',
    '+1555011103',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    timestamp '2045-06-04 12:00:00' at time zone 'America/Sao_Paulo',
    'user',
    '00000000-0000-0000-0000-000000010101',
    timestamp '2045-06-04 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000011104',
    'T10.1 Qualified response answered',
    '+1555011104',
    (select id from public.pipeline_stages where system_kind = 'new_lead'),
    timestamp '2045-05-20 12:00:00' at time zone 'America/Sao_Paulo',
    'user',
    '00000000-0000-0000-0000-000000010101',
    timestamp '2045-05-20 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000011105',
    'T10.1 Qualified response pending',
    '+1555011105',
    (select id from public.pipeline_stages where system_kind = 'qualified'),
    timestamp '2045-06-15 10:00:00' at time zone 'America/Sao_Paulo',
    'user',
    '00000000-0000-0000-0000-000000010102',
    timestamp '2045-05-21 12:00:00' at time zone 'America/Sao_Paulo'
  );

update public.contacts
set stage_entered_at =
  timestamp '2045-06-15 10:00:00' at time zone 'America/Sao_Paulo'
where id = '00000000-0000-0000-0000-000000011105';

insert into public.activities (
  contact_id,
  type,
  payload,
  actor_kind,
  created_at
)
values
  (
    '00000000-0000-0000-0000-000000011101',
    'stage_changed',
    pg_catalog.jsonb_build_object(
      'to_stage_id',
      (select id from public.pipeline_stages where system_kind = 'qualified')
    ),
    'system',
    timestamp '2045-07-02 12:00:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000011104',
    'stage_changed',
    pg_catalog.jsonb_build_object(
      'to_stage_id',
      (select id from public.pipeline_stages where system_kind = 'qualified')
    ),
    'system',
    timestamp '2045-06-10 10:00:00' at time zone 'America/Sao_Paulo'
  );

insert into public.conversations (id, channel_id, contact_id)
values
  (
    '00000000-0000-0000-0000-000000011201',
    '00000000-0000-0000-0000-000000010801',
    '00000000-0000-0000-0000-000000011104'
  ),
  (
    '00000000-0000-0000-0000-000000011202',
    '00000000-0000-0000-0000-000000010801',
    '00000000-0000-0000-0000-000000011105'
  );

insert into public.messages (
  id,
  conversation_id,
  channel_id,
  direction,
  sender_kind,
  status,
  type,
  body,
  wa_timestamp,
  created_at
)
values
  (
    '00000000-0000-0000-0000-000000011301',
    '00000000-0000-0000-0000-000000011201',
    '00000000-0000-0000-0000-000000010801',
    'out',
    'user',
    'sent',
    'text',
    'T10.1 user response after qualification',
    null,
    timestamp '2045-06-10 10:30:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000011302',
    '00000000-0000-0000-0000-000000011202',
    '00000000-0000-0000-0000-000000010801',
    'out',
    'user',
    'sent',
    'text',
    'T10.1 user response before qualification',
    timestamp '2045-06-15 09:50:00' at time zone 'America/Sao_Paulo',
    timestamp '2045-06-15 09:50:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000011303',
    '00000000-0000-0000-0000-000000011202',
    '00000000-0000-0000-0000-000000010801',
    'out',
    'ai',
    'sent',
    'text',
    'T10.1 AI response after qualification',
    timestamp '2045-06-15 10:05:00' at time zone 'America/Sao_Paulo',
    timestamp '2045-06-15 10:05:00' at time zone 'America/Sao_Paulo'
  ),
  (
    '00000000-0000-0000-0000-000000011304',
    '00000000-0000-0000-0000-000000011202',
    '00000000-0000-0000-0000-000000010801',
    'out',
    'automation',
    'sent',
    'text',
    'T10.1 automation response after qualification',
    timestamp '2045-06-15 10:10:00' at time zone 'America/Sao_Paulo',
    timestamp '2045-06-15 10:10:00' at time zone 'America/Sao_Paulo'
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010103","role":"authenticated"}',
  true
);
select set_config(
  'test.t10_1.qualification_metrics',
  public.dashboard_metrics(date '2045-06-01', date '2045-06-30')::text,
  true
);

select is(
  (
    (current_setting('test.t10_1.qualification_metrics')::jsonb
      -> 'qualification' ->> 'leads')::integer
    - (current_setting('test.t10_1.qualification_baseline')::jsonb
      -> 'qualification' ->> 'leads')::integer
  ),
  3,
  'qualification rate denominator includes only new leads in the period'
);
select is(
  (
    (current_setting('test.t10_1.qualification_metrics')::jsonb
      -> 'qualification' ->> 'qualified')::integer
    - (current_setting('test.t10_1.qualification_baseline')::jsonb
      -> 'qualification' ->> 'qualified')::integer
  ),
  1,
  'qualification rate counts a lead with a stage_changed activity into Qualificado'
);
select is(
  (
    current_setting('test.t10_1.qualification_metrics')::jsonb
      -> 'qualified_response' ->> 'answered'
  )::integer,
  1,
  'qualified response counts the first user reply'
);
select is(
  (
    current_setting('test.t10_1.qualification_metrics')::jsonb
      -> 'qualified_response' ->> 'pending'
  )::integer,
  1,
  'qualified response counts a contact without an eligible user reply as pending'
);
select is(
  (
    current_setting('test.t10_1.qualification_metrics')::jsonb
      -> 'qualified_response' ->> 'avg_seconds'
  )::integer,
  1800,
  'qualified response average uses the user reply timestamp 30 minutes later'
);
select is(
  (
    select (seller.value ->> 'reached_qualified')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.qualification_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id' = '00000000-0000-0000-0000-000000010101'
  ),
  1,
  'seller reached_qualified counts the assigned period lead with a qualification event'
);
select is(
  (
    select (seller.value ->> 'response_answered')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.qualification_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id' = '00000000-0000-0000-0000-000000010101'
  ),
  1,
  'seller response metrics include the answered qualified contact'
);
select is(
  (
    select (seller.value ->> 'response_avg_seconds')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.qualification_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id' = '00000000-0000-0000-0000-000000010101'
  ),
  1800,
  'seller response average uses the first user reply'
);
select is(
  (
    select (seller.value ->> 'reached_qualified')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.qualification_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id' = '00000000-0000-0000-0000-000000010102'
  ),
  0,
  'seller reached_qualified excludes a period lead without a qualification event'
);
select is(
  (
    select (seller.value ->> 'response_answered')::integer
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.qualification_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id' = '00000000-0000-0000-0000-000000010102'
  ),
  0,
  'AI, automation, and pre-qualification user messages do not count as seller replies'
);
select ok(
  (
    select seller.value ->> 'response_avg_seconds' is null
    from pg_catalog.jsonb_array_elements(
      current_setting('test.t10_1.qualification_metrics')::jsonb -> 'sellers'
    ) as seller(value)
    where seller.value ->> 'user_id' = '00000000-0000-0000-0000-000000010102'
  ),
  'seller response average is null when there are no answered qualified contacts'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010101","role":"authenticated"}',
  true
);
set local role authenticated;
select set_config(
  'test.t10_1.qualification_seller_metrics',
  public.dashboard_metrics(date '2045-06-01', date '2045-06-30')::text,
  true
);
select is(
  pg_catalog.jsonb_array_length(
    current_setting('test.t10_1.qualification_seller_metrics')::jsonb
      -> 'sellers'
  ),
  1,
  'seller without dashboard.view_all sees only their own seller row'
);
select is(
  (
    current_setting('test.t10_1.qualification_seller_metrics')::jsonb
      -> 'sellers' -> 0 ->> 'user_id'
  )::uuid,
  '00000000-0000-0000-0000-000000010101'::uuid,
  'scoped seller row belongs to the caller'
);
select is(
  (
    current_setting('test.t10_1.qualification_seller_metrics')::jsonb
      -> 'qualification' ->> 'leads'
  )::integer,
  2,
  'scoped qualification metric counts only the caller’s new leads'
);
select is(
  (
    current_setting('test.t10_1.qualification_seller_metrics')::jsonb
      -> 'qualified_response' ->> 'answered'
  )::integer,
  1,
  'scoped qualified response metric includes only the caller’s assigned contacts'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

select * from finish();
rollback;
