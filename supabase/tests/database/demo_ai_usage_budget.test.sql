begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
update public.deployment_environment
set name = 'staging'
where id = 1;
update public.store_settings
set timezone = 'America/Sao_Paulo'
where id = 1;
update public.cost_settings
set ai_budget_usd = 1,
    budget_alert_month = null
where id = 1;

insert into public.roles (key, name_pt, is_system)
values
  ('budget_cost_viewer', 'Budget Cost Viewer', false),
  ('budget_no_costs', 'Budget Without Costs', false);

insert into public.role_permissions (role_key, permission_key)
values ('budget_cost_viewer', 'costs.manage');

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-4000-8000-000000010003',
    'budget-cost-viewer@example.test',
    '{"role":"budget_cost_viewer"}',
    '{"full_name":"Budget Cost Viewer"}'
  ),
  (
    '00000000-0000-4000-8000-000000010004',
    'budget-no-costs@example.test',
    '{"role":"budget_no_costs"}',
    '{"full_name":"Budget Without Costs"}'
  );

insert into public.contacts (id, name)
values (
  '00000000-0000-0000-0000-000000010001',
  'Non-demo budget test contact'
);
insert into public.conversations (id, channel_id, contact_id)
values (
  '00000000-0000-0000-0000-000000010002',
  (select id from public.channels order by created_at, id limit 1),
  '00000000-0000-0000-0000-000000010001'
);

select set_config(
  'test.demo_budget.month_start',
  pg_catalog.date_trunc(
    'month',
    pg_catalog.now() at time zone 'America/Sao_Paulo'
  )::date::text,
  true
);
select set_config(
  'test.demo_budget.notifications_before',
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
  'demo data seeds with a current-month budget fixture'
);
select ok(
  (
    select coalesce(pg_catalog.sum(event.cost_usd), 0) > 0.8
    from public.ai_usage_events as event
    where event.is_demo
      and event.created_at >= current_setting('test.demo_budget.month_start')::date
        ::timestamp without time zone at time zone 'America/Sao_Paulo'
      and event.created_at < (
        current_setting('test.demo_budget.month_start')::date + interval '1 month'
      )::date::timestamp without time zone at time zone 'America/Sao_Paulo'
  ),
  'seeded demo usage exceeds 80 percent of the monthly budget'
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications
    where type = 'ai_budget'
  ),
  current_setting('test.demo_budget.notifications_before')::integer,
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
    current_setting('test.demo_budget.month_start')::date::timestamp
      without time zone at time zone 'America/Sao_Paulo'
  ) + interval '1 day',
  'test_reply',
  'test',
  'gpt-4.1-mini',
  0.10,
  'demo-budget-filter-test',
  '00000000-0000-0000-0000-000000010002',
  false
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications
    where type = 'ai_budget'
  ),
  current_setting('test.demo_budget.notifications_before')::integer,
  'monthly alert spend ignores seeded demo usage'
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
    current_setting('test.demo_budget.month_start')::date::timestamp
      without time zone at time zone 'America/Sao_Paulo'
  ) + interval '2 days',
  'test_reply',
  'test',
  'gpt-4.1-mini',
  0.80,
  'editable-budget-permissions-test',
  '00000000-0000-0000-0000-000000010002',
  false
);
select ok(
  exists (
    select 1
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-4000-8000-000000010003'
  ),
  'budget alerts go to active custom roles with costs.manage'
);
select ok(
  not exists (
    select 1
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-4000-8000-000000010004'
  ),
  'budget alerts exclude active custom roles without costs.manage'
);

select * from finish();
rollback;
