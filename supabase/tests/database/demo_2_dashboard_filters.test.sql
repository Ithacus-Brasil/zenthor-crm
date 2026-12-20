begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config('app.demo_seed', 'on', true);

insert into auth.users (
  id,
  email,
  raw_app_meta_data,
  raw_user_meta_data
)
values (
  '00000000-0000-0000-0000-000000020301',
  'demo-2-admin@example.test',
  '{"role":"admin"}',
  '{"full_name":"DEMO-2 Admin"}'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  qualification_incomplete,
  handoff_at,
  stage_entered_at,
  created_at,
  is_demo
)
values (
  '00000000-0000-0000-0000-000000020201',
  'DEMO-2 Contact',
  '+1555020201',
  (select id from public.pipeline_stages where system_kind = 'new_lead'),
  'user',
  '00000000-0000-0000-0000-000000020301',
  false,
  timestamptz '2098-11-16 12:00:00+00',
  timestamptz '2098-11-15 12:00:00+00',
  timestamptz '2098-11-15 12:00:00+00',
  true
);

select set_config('app.demo_seed', 'off', true);

insert into public.ai_usage_events (
  created_at,
  purpose,
  mode,
  model,
  cost_usd,
  price_version,
  is_demo
)
values (
  timestamptz '2098-11-15 12:00:00+00',
  'test_reply',
  'test',
  'gpt-4.1-mini',
  2.50,
  'demo-2-test',
  true
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000020301","role":"authenticated"}',
  true
);

select ok(
  public.has_demo_data(),
  'authenticated users can detect demo contacts'
);
select is(
  (
    public.dashboard_metrics(
      date '2098-11-01',
      date '2098-11-30'
    )->'leads'->>'count'
  )::integer,
  1,
  'dashboard metrics include demo contacts by default'
);
select is(
  (
    public.dashboard_metrics(
      date '2098-11-01',
      date '2098-11-30',
      false
    )->'leads'->>'count'
  )::integer,
  0,
  'dashboard metrics exclude demo contacts when requested'
);
select is(
  coalesce(
    (
      select (seller.value ->> 'qualified')::integer
      from pg_catalog.jsonb_array_elements(
        public.dashboard_metrics(
          date '2098-11-01',
          date '2098-11-30'
        )->'sellers'
      ) as seller(value)
      where seller.value ->> 'user_id'
        = '00000000-0000-0000-0000-000000020301'
    ),
    0
  ),
  1,
  'seller qualified metrics include demo contacts by default'
);
select is(
  coalesce(
    (
      select (seller.value ->> 'qualified')::integer
      from pg_catalog.jsonb_array_elements(
        public.dashboard_metrics(
          date '2098-11-01',
          date '2098-11-30',
          false
        )->'sellers'
      ) as seller(value)
      where seller.value ->> 'user_id'
        = '00000000-0000-0000-0000-000000020301'
    ),
    0
  ),
  0,
  'seller qualified metrics exclude demo contacts when requested'
);
select is(
  (
    public.crm_costs_summary(date '2098-11-01')->'ai'->>'total_usd'
  )::numeric,
  2.50::numeric,
  'CRM costs include demo usage by default'
);
select is(
  (
    public.crm_costs_summary(date '2098-11-01', false)->'ai'->>'total_usd'
  )::numeric,
  0::numeric,
  'CRM costs exclude demo usage when requested'
);

select * from finish();
rollback;
