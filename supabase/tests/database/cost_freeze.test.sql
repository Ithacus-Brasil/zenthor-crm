begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select set_config(
  'test.cost_freeze.current_month',
  date_trunc('month', now() at time zone 'America/Sao_Paulo')::date::text,
  true
);
select set_config(
  'test.cost_freeze.past_month',
  (
    date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
      - interval '1 month'
  )::date::text,
  true
);
select set_config(
  'test.cost_freeze.backfill_month',
  (
    date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
      - interval '24 months'
  )::date::text,
  true
);
select set_config(
  'test.cost_freeze.no_snapshot_month',
  (
    date_trunc('month', now() at time zone 'America/Sao_Paulo')::date
      - interval '36 months'
  )::date::text,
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
    '00000000-0000-0000-8000-000000090001',
    'cost-freeze-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Cost freeze admin"}'
  ),
  (
    '00000000-0000-0000-8000-000000090002',
    'cost-freeze-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Cost freeze manager"}'
  );

update public.store_settings
set timezone = 'America/Sao_Paulo'
where id = 1;

update public.cost_settings
set usd_brl_rate = 5.1234,
    ai_budget_usd = 30
where id = 1;

insert into public.fixed_costs (id, name, amount, currency, sort_order)
values (
  '00000000-0000-4000-8000-000000090003',
  'Cost freeze fixture',
  120,
  'BRL',
  0
);

delete from public.monthly_cost_snapshots
where month = current_setting('test.cost_freeze.past_month')::date;

select public.close_cost_month(
  current_setting('test.cost_freeze.past_month')::date
);
select set_config(
  'test.cost_freeze.closed_at',
  (
    select snapshot.closed_at::text
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = current_setting('test.cost_freeze.past_month')::date
  ),
  true
);

update public.cost_settings
set usd_brl_rate = 6.4321,
    ai_budget_usd = 45
where id = 1;

update public.fixed_costs
set amount = 240
where id = '00000000-0000-4000-8000-000000090003';

select public.close_cost_month(
  current_setting('test.cost_freeze.past_month')::date
);

select is(
  (
    select count(*)::integer
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = current_setting('test.cost_freeze.past_month')::date
  ),
  1,
  'closing the same month twice is idempotent'
);
select is(
  (
    select snapshot.usd_brl_rate
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = current_setting('test.cost_freeze.past_month')::date
  ),
  5.1234::numeric,
  'idempotent close preserves the original exchange rate'
);
select is(
  (
    select snapshot.closed_at::text
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = current_setting('test.cost_freeze.past_month')::date
  ),
  current_setting('test.cost_freeze.closed_at'),
  'idempotent close preserves the original close timestamp'
);
select is(
  (
    select snapshot.fixed_costs -> 0 ->> 'label'
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = current_setting('test.cost_freeze.past_month')::date
  ),
  'Cost freeze fixture',
  'close stores fixed costs with their snapshot labels'
);

update public.cost_settings
set usd_brl_rate = 7.6543,
    ai_budget_usd = 55
where id = 1;

update public.fixed_costs
set amount = 360
where id = '00000000-0000-4000-8000-000000090003';

delete from public.monthly_cost_snapshots
where month = current_setting('test.cost_freeze.backfill_month')::date;

insert into public.ai_usage_events (
  created_at,
  purpose,
  mode,
  model,
  cost_usd,
  price_version
)
values (
  (
    current_setting('test.cost_freeze.backfill_month')::date
      + interval '14 days 10 hours'
  ) at time zone 'America/Sao_Paulo',
  'test_reply',
  'test',
  'gpt-4.1-mini',
  0.01,
  'cost-freeze-pgtap'
);

select public.backfill_monthly_cost_snapshots();

select is(
  (
    select snapshot.usd_brl_rate
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = current_setting('test.cost_freeze.backfill_month')::date
  ),
  7.6543::numeric,
  'backfill snapshots the current exchange rate for a month with usage'
);
select is(
  (
    select snapshot.ai_budget_usd
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = current_setting('test.cost_freeze.backfill_month')::date
  ),
  55::numeric,
  'backfill snapshots the current AI budget'
);
select is(
  (
    select (item.value ->> 'amount')::numeric
    from public.monthly_cost_snapshots as snapshot
    cross join lateral jsonb_array_elements(snapshot.fixed_costs) as item(value)
    where snapshot.month = current_setting('test.cost_freeze.backfill_month')::date
      and item.value ->> 'label' = 'Cost freeze fixture'
  ),
  360::numeric,
  'backfill snapshots the current fixed costs'
);

delete from public.ai_usage_events
where created_at >=
  current_setting('test.cost_freeze.no_snapshot_month')::date::timestamp
    at time zone 'America/Sao_Paulo'
  and created_at <
    (
      current_setting('test.cost_freeze.no_snapshot_month')::date
        + interval '1 month'
    )::timestamp at time zone 'America/Sao_Paulo';
delete from public.monthly_cost_snapshots
where month = current_setting('test.cost_freeze.no_snapshot_month')::date;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-8000-000000090001","role":"authenticated"}',
  true
);

select is(
  (
    select count(*)::integer
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = current_setting('test.cost_freeze.past_month')::date
  ),
  1,
  'admins can read closed cost snapshots'
);
select is(
  (
    select (
      public.crm_costs_summary(
        current_setting('test.cost_freeze.past_month')::date
      )->>'usd_brl_rate'
    )::numeric
  ),
  5.1234::numeric,
  'past-month summary reads the snapshot exchange rate after settings change'
);
select is(
  (
    select (
      public.crm_costs_summary(
        current_setting('test.cost_freeze.past_month')::date
      )->>'ai_budget_usd'
    )::numeric
  ),
  30::numeric,
  'past-month summary reads the snapshot budget after settings change'
);
select is(
  (
    select (item.value ->> 'amount')::numeric
    from jsonb_array_elements(
      public.crm_costs_summary(
        current_setting('test.cost_freeze.past_month')::date
      )->'fixed'
    ) as item(value)
    where item.value ->> 'name' = 'Cost freeze fixture'
  ),
  120::numeric,
  'past-month summary reads snapshot fixed costs after settings change'
);
select is(
  (
    select (
      public.crm_costs_summary(
        current_setting('test.cost_freeze.current_month')::date
      )->>'usd_brl_rate'
    )::numeric
  ),
  7.6543::numeric,
  'current-month summary reads the live exchange rate'
);
select is(
  (
    select (
      public.crm_costs_summary(
        current_setting('test.cost_freeze.current_month')::date
      )->>'ai_budget_usd'
    )::numeric
  ),
  55::numeric,
  'current-month summary reads the live AI budget'
);
select is(
  (
    select (item.value ->> 'amount')::numeric
    from jsonb_array_elements(
      public.crm_costs_summary(
        current_setting('test.cost_freeze.current_month')::date
      )->'fixed'
    ) as item(value)
    where item.value ->> 'id' = '00000000-0000-4000-8000-000000090003'
  ),
  360::numeric,
  'current-month summary reads live fixed costs'
);
select is(
  (
    select (
      public.crm_costs_summary(
        current_setting('test.cost_freeze.past_month')::date
      )->>'frozen'
    )::boolean
  ),
  true,
  'a past month with a snapshot is marked frozen'
);
select is(
  (
    select (
      public.crm_costs_summary(
        current_setting('test.cost_freeze.no_snapshot_month')::date
      )->>'frozen'
    )::boolean
  ),
  false,
  'a past month without a snapshot is not marked frozen'
);
select is(
  (
    select (
      public.crm_costs_summary(
        current_setting('test.cost_freeze.current_month')::date
      )->>'frozen'
    )::boolean
  ),
  false,
  'the current month is not marked frozen'
);
select is(
  (
    select (
      public.crm_costs_summary(
        current_setting('test.cost_freeze.no_snapshot_month')::date
      )->>'usd_brl_rate'
    )::numeric
  ),
  7.6543::numeric,
  'a past month without a snapshot uses the live exchange rate'
);
select is(
  (
    select (
      public.crm_costs_summary(
        current_setting('test.cost_freeze.no_snapshot_month')::date
      )->>'ai_budget_usd'
    )::numeric
  ),
  55::numeric,
  'a past month without a snapshot uses the live AI budget'
);
select is(
  (
    select (item.value ->> 'amount')::numeric
    from jsonb_array_elements(
      public.crm_costs_summary(
        current_setting('test.cost_freeze.no_snapshot_month')::date
      )->'fixed'
    ) as item(value)
    where item.value ->> 'id' = '00000000-0000-4000-8000-000000090003'
  ),
  360::numeric,
  'a past month without a snapshot uses live fixed costs'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.monthly_cost_snapshots',
    'INSERT'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.monthly_cost_snapshots',
    'UPDATE'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.monthly_cost_snapshots',
    'DELETE'
  ),
  'authenticated clients have no snapshot write privileges'
);
select ok(
  pg_temp.sqlstate_is(
    $$insert into public.monthly_cost_snapshots (
      month,
      usd_brl_rate,
      fixed_costs,
      ai_budget_usd
    )
    values ('2020-01-01', 5.4, '[]'::jsonb, 30)$$,
    '42501'
  ),
  'authenticated clients cannot insert cost snapshots'
);
select ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'public.close_cost_month(date)',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'public.backfill_monthly_cost_snapshots()',
    'EXECUTE'
  ),
  'authenticated clients cannot invoke snapshot write functions'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-8000-000000090002","role":"authenticated"}',
  true
);

select is(
  (
    select count(*)::integer
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = current_setting('test.cost_freeze.past_month')::date
  ),
  0,
  'non-admins cannot read cost snapshots'
);

select * from finish();
rollback;
