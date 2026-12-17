begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config(
  'test.cost_mutation.previous_month',
  (
    date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
      - interval '1 month'
  )::date::text,
  true
);
select set_config(
  'test.cost_mutation.older_month',
  (
    date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
      - interval '2 months'
  )::date::text,
  true
);

update public.store_settings
set timezone = 'America/Sao_Paulo'
where id = 1;

update public.cost_settings
set usd_brl_rate = 4.3210,
    ai_budget_usd = 31
where id = 1;

insert into public.fixed_costs (id, name, amount, currency, sort_order)
values (
  '00000000-0000-4000-8000-000000091001',
  'Pre-change fixed cost',
  120,
  'BRL',
  0
);

delete from public.monthly_cost_snapshots
where month in (
  current_setting('test.cost_mutation.previous_month')::date,
  current_setting('test.cost_mutation.older_month')::date
);

insert into public.ai_usage_events (
  created_at,
  purpose,
  mode,
  model,
  cost_usd,
  price_version
)
values
  (
    (
      current_setting('test.cost_mutation.previous_month')::date
        + interval '14 days 10 hours'
    ) at time zone 'America/Sao_Paulo',
    'reply',
    'live',
    'gpt-4.1-mini',
    0.01,
    'cost-freeze-trigger-test'
  ),
  (
    (
      current_setting('test.cost_mutation.older_month')::date
        + interval '14 days 10 hours'
    ) at time zone 'America/Sao_Paulo',
    'reply',
    'live',
    'gpt-4.1-mini',
    0.01,
    'cost-freeze-trigger-test'
  );

update public.cost_settings
set usd_brl_rate = 6.4321,
    ai_budget_usd = 45
where id = 1;

select is(
  (
    select snapshot.usd_brl_rate
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month =
      current_setting('test.cost_mutation.previous_month')::date
  ),
  4.3210::numeric,
  'cost-setting updates close a missing past month before changing the rate'
);
select is(
  (
    select (item.value ->> 'amount')::numeric
    from public.monthly_cost_snapshots as snapshot
    cross join lateral jsonb_array_elements(snapshot.fixed_costs) as item(value)
    where snapshot.month =
      current_setting('test.cost_mutation.previous_month')::date
      and item.value ->> 'label' = 'Pre-change fixed cost'
  ),
  120::numeric,
  'cost-setting updates preserve fixed costs from before the change'
);

delete from public.monthly_cost_snapshots
where month = current_setting('test.cost_mutation.older_month')::date;

insert into public.fixed_costs (id, name, amount, currency, sort_order)
values (
  '00000000-0000-4000-8000-000000091002',
  'Post-close fixed cost',
  80,
  'BRL',
  1
);

select is(
  (
    select snapshot.usd_brl_rate
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month =
      current_setting('test.cost_mutation.older_month')::date
  ),
  6.4321::numeric,
  'fixed-cost inserts close a missing past month before changing costs'
);
select is(
  (
    select count(*)::integer
    from public.monthly_cost_snapshots as snapshot
    cross join lateral jsonb_array_elements(snapshot.fixed_costs) as item(value)
    where snapshot.month =
      current_setting('test.cost_mutation.older_month')::date
      and item.value ->> 'label' = 'Post-close fixed cost'
  ),
  0,
  'fixed-cost snapshots omit the cost being inserted'
);

select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.close_missing_cost_snapshots_before_mutation()',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'public.close_missing_cost_snapshots_before_mutation()',
    'EXECUTE'
  ),
  'client roles cannot execute the snapshot trigger function'
);

delete from public.cost_settings where id = 1;
select lives_ok(
  'select public.close_missing_monthly_cost_snapshots()',
  'catch-up returns while cost settings are absent'
);
select lives_ok(
  'insert into public.cost_settings (id, usd_brl_rate, ai_budget_usd) values (1, 5.4, 30)',
  'the seed insert succeeds while the snapshot trigger is installed'
);
select is(
  (select count(*)::integer from public.cost_settings where id = 1),
  1,
  'the cost settings seed row is restored'
);

select * from finish();
rollback;
