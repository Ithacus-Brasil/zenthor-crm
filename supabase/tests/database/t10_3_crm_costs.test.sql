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
    '00000000-0000-0000-0000-000000010301',
    't10-3-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"T10.3 Admin"}'
  ),
  (
    '00000000-0000-0000-0000-000000010302',
    't10-3-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T10.3 Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000010303',
    't10-3-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"T10.3 Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000010304',
    't10-3-inactive-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"T10.3 Inactive Admin"}'
  );

update public.profiles
set active = false
where id = '00000000-0000-0000-0000-000000010304';

update public.store_settings
set timezone = 'America/Sao_Paulo'
where id = 1;

update public.cost_settings
set usd_brl_rate = 5.40,
    ai_budget_usd = 30,
    budget_alert_month = null
where id = 1;

insert into public.fixed_costs (
  id,
  name,
  amount,
  currency,
  sort_order
)
values (
  '00000000-0000-0000-0000-000000010599',
  'Private fixture',
  1,
  'BRL',
  99
);

insert into public.channels (id, label)
values
  ('00000000-0000-0000-0000-000000010801', 'T10.3 Costs channel A'),
  ('00000000-0000-0000-0000-000000010802', 'T10.3 Costs channel B');

insert into public.contacts (id, name)
values
  ('00000000-0000-0000-0000-000000010201', 'T10.3 Costs contact A'),
  ('00000000-0000-0000-0000-000000010202', 'T10.3 Costs contact B'),
  ('00000000-0000-0000-0000-000000010203', 'T10.3 Costs contact C');

insert into public.conversations (id, channel_id, contact_id)
values
  (
    '00000000-0000-0000-0000-000000010401',
    '00000000-0000-0000-0000-000000010801',
    '00000000-0000-0000-0000-000000010201'
  ),
  (
    '00000000-0000-0000-0000-000000010402',
    '00000000-0000-0000-0000-000000010801',
    '00000000-0000-0000-0000-000000010202'
  ),
  (
    '00000000-0000-0000-0000-000000010403',
    '00000000-0000-0000-0000-000000010802',
    '00000000-0000-0000-0000-000000010203'
  ),
  (
    '00000000-0000-0000-0000-000000010404',
    '00000000-0000-0000-0000-000000010801',
    '00000000-0000-0000-0000-000000010203'
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010302","role":"authenticated"}',
  true
);

select is(
  (select count(*)::integer from public.cost_settings),
  0,
  'managers cannot read cost settings'
);
select is(
  (select count(*)::integer from public.fixed_costs),
  0,
  'managers cannot read fixed costs'
);
select ok(
  pg_temp.sqlstate_is(
    $$insert into public.cost_settings (id) values (1)$$,
    '42501'
  ),
  'managers cannot insert cost settings'
);
select ok(
  pg_temp.sqlstate_is(
    $$insert into public.fixed_costs (name, amount, currency)
      values ('Manager cost', 1, 'BRL')$$,
    '42501'
  ),
  'managers cannot insert fixed costs'
);
select ok(
  pg_temp.sqlstate_is(
    $$select public.crm_costs_summary(date '2026-11-01')$$,
    '42501'
  ),
  'managers cannot call the CRM costs summary'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010303","role":"authenticated"}',
  true
);

select is(
  (select count(*)::integer from public.cost_settings),
  0,
  'sellers cannot read cost settings'
);
select is(
  (select count(*)::integer from public.fixed_costs),
  0,
  'sellers cannot read fixed costs'
);
select ok(
  pg_temp.sqlstate_is(
    $$insert into public.cost_settings (id) values (1)$$,
    '42501'
  ),
  'sellers cannot insert cost settings'
);
select ok(
  pg_temp.sqlstate_is(
    $$insert into public.fixed_costs (name, amount, currency)
      values ('Seller cost', 1, 'BRL')$$,
    '42501'
  ),
  'sellers cannot insert fixed costs'
);
select ok(
  pg_temp.sqlstate_is(
    $$select public.crm_costs_summary(date '2026-11-01')$$,
    '42501'
  ),
  'sellers cannot call the CRM costs summary'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

delete from public.fixed_costs
where id = '00000000-0000-0000-0000-000000010599';

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010301","role":"authenticated"}',
  true
);

select is(
  (select count(*)::integer from public.cost_settings),
  1,
  'admins can read the singleton cost settings row'
);
select ok(
  pg_catalog.has_table_privilege(
    'authenticated',
    'public.cost_settings',
    'SELECT, INSERT, UPDATE'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.cost_settings',
    'DELETE'
  ),
  'admins can select, insert, and update cost settings but cannot delete'
);

update public.cost_settings
set usd_brl_rate = 5.45
where id = 1;

select is(
  (select usd_brl_rate from public.cost_settings where id = 1),
  5.45::numeric,
  'admins can update cost settings'
);

insert into public.fixed_costs (id, name, amount, currency, sort_order)
values
  (
    '00000000-0000-0000-0000-000000010501',
    'T10.3 server fixture',
    78.99,
    'BRL',
    2
  ),
  (
    '00000000-0000-0000-0000-000000010502',
    'T10.3 database fixture',
    25,
    'USD',
    1
  );

update public.fixed_costs
set amount = 79.99
where id = '00000000-0000-0000-0000-000000010501';

select is(
  (
    select count(*)::integer
    from public.fixed_costs
    where id = '00000000-0000-0000-0000-000000010501'
      and amount = 79.99
  ),
  1,
  'admins can update fixed costs'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

delete from public.monthly_cost_snapshots
where month in (date '2026-10-01', date '2026-11-01');

select public.close_cost_month(date '2026-10-01');
select public.close_cost_month(date '2026-11-01');

insert into public.ai_usage_events (
  created_at,
  purpose,
  mode,
  model,
  audio_seconds,
  cost_usd,
  price_version,
  conversation_id
)
values
  (
    timestamp '2026-11-15 10:00:00' at time zone 'America/Sao_Paulo',
    'reply',
    'live',
    'gpt-4.1-mini',
    null,
    1.20,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010401'
  ),
  (
    timestamp '2026-11-16 10:00:00' at time zone 'America/Sao_Paulo',
    'reply',
    'live',
    'gpt-4.1-mini',
    null,
    0.30,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010401'
  ),
  (
    timestamp '2026-11-17 10:00:00' at time zone 'America/Sao_Paulo',
    'reply',
    'live',
    'gpt-4.1-mini',
    null,
    0.70,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010402'
  ),
  (
    timestamp '2026-11-18 10:00:00' at time zone 'America/Sao_Paulo',
    'reply',
    'live',
    'gpt-4.1-mini',
    null,
    null,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010403'
  ),
  (
    timestamp '2026-11-18 12:00:00' at time zone 'America/Sao_Paulo',
    'follow_up',
    'live',
    'gpt-4.1-mini',
    null,
    0.05,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010404'
  ),
  (
    timestamp '2026-11-19 10:00:00' at time zone 'America/Sao_Paulo',
    'reply',
    'test',
    'gpt-4.1-mini',
    null,
    0.40,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010403'
  ),
  (
    timestamp '2026-11-20 10:00:00' at time zone 'America/Sao_Paulo',
    'transcription_auto',
    'live',
    'gpt-4o-mini-transcribe',
    600,
    0.60,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010401'
  ),
  (
    timestamp '2026-11-21 10:00:00' at time zone 'America/Sao_Paulo',
    'transcription_on_demand',
    'live',
    'gpt-4o-mini-transcribe',
    1200,
    0.15,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010402'
  ),
  (
    timestamp '2026-11-22 10:00:00' at time zone 'America/Sao_Paulo',
    'test_reply',
    'test',
    'gpt-4.1-mini',
    null,
    0.25,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010403'
  ),
  (
    timestamptz '2026-11-01 02:00:00+00',
    'test_reply',
    'test',
    'gpt-4.1-mini',
    null,
    0.11,
    '2026-12-13',
    '00000000-0000-0000-0000-000000010403'
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000010301","role":"authenticated"}',
  true
);

select is(
  (
    select public.crm_costs_summary(date '2026-11-01')->'ai'->'reply'
      ->>'conversations'
  )::integer,
  4,
  'live reply and follow-up conversations are counted distinctly'
);
select is(
  (
    select (public.crm_costs_summary(date '2026-11-01')->'ai'->'reply'
      ->>'cost_usd')::numeric
  ),
  2.25::numeric,
  'reply costs include live reply and follow-up events'
);
select is(
  (
    select (public.crm_costs_summary(date '2026-11-01')->'ai'
      ->'transcription'->>'cost_usd')::numeric
  ),
  0.75::numeric,
  'transcription costs include both purposes'
);
select is(
  (
    select (public.crm_costs_summary(date '2026-11-01')->'ai'
      ->'transcription'->>'minutes')::numeric
  ),
  30.0::numeric,
  'transcription minutes sum audio seconds and round to one decimal'
);
select is(
  (
    select (public.crm_costs_summary(date '2026-11-01')->'ai'
      ->'test'->>'cost_usd')::numeric
  ),
  0.25::numeric,
  'the test bucket contains test_reply events'
);
select is(
  (
    select (public.crm_costs_summary(date '2026-11-01')->'ai'
      ->>'total_usd')::numeric
  ),
  3.65::numeric,
  'total cost includes all priced purposes and modes'
);
select is(
  (
    select (public.crm_costs_summary(date '2026-11-01')->'ai'
      ->>'unpriced_calls')::integer
  ),
  1,
  'summary counts unpriced usage events'
);
select is(
  (
    select (public.crm_costs_summary(date '2026-10-01')->'ai'
      ->>'total_usd')::numeric
  ),
  0.11::numeric,
  '02:00 UTC on November 1 belongs to October in store time'
);
select is(
  (
    select (public.crm_costs_summary(date '2026-11-01')->'ai'
      ->>'total_usd')::numeric
  ),
  3.65::numeric,
  'store-local month boundaries exclude the prior-month event'
);
select is(
  (
    select array_agg(entry.value->>'name' order by entry.ordinality)
    from jsonb_array_elements(
      public.crm_costs_summary(date '2026-11-01')->'fixed'
    ) with ordinality as entry(value, ordinality)
    where entry.value->>'name' like 'T10.3 %'
  ),
  array['T10.3 database fixture', 'T10.3 server fixture']::text[],
  'fixed costs follow sort_order then name'
);
select ok(
  pg_temp.sqlstate_is(
    $$select public.crm_costs_summary(date '2026-11-02')$$,
    '22023'
  ),
  'summary rejects a month that is not the first day'
);

select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'cost_settings'
      and record_id = '1'
      and action = 'update'
      and actor_id = '00000000-0000-0000-0000-000000010301'
  ),
  1,
  'cost settings updates write audit rows'
);
select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'fixed_costs'
      and record_id in (
        '00000000-0000-0000-0000-000000010501',
        '00000000-0000-0000-0000-000000010502'
      )
      and actor_id = '00000000-0000-0000-0000-000000010301'
  ),
  3,
  'fixed-cost insertions and updates write audit rows'
);

delete from public.fixed_costs
where id = '00000000-0000-0000-0000-000000010502';

select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'fixed_costs'
      and record_id = '00000000-0000-0000-0000-000000010502'
      and action = 'delete'
      and actor_id = '00000000-0000-0000-0000-000000010301'
  ),
  1,
  'fixed-cost deletions write audit rows'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select set_config(
  'test.t10_3.current_month',
  pg_catalog.date_trunc(
    'month',
    pg_catalog.now() at time zone 'America/Sao_Paulo'
  )::date::text,
  true
);
select set_config(
  'test.t10_3.alert_budget',
  (
    (
      select coalesce(sum(coalesce(event.cost_usd, 0)), 0)
      from public.ai_usage_events as event
      where event.created_at >= current_setting('test.t10_3.current_month')::date
          ::timestamp without time zone at time zone 'America/Sao_Paulo'
        and event.created_at < (
          current_setting('test.t10_3.current_month')::date + interval '1 month'
        )::date::timestamp without time zone at time zone 'America/Sao_Paulo'
    ) * 2 + 100
  )::text,
  true
);
select set_config(
  'test.t10_3.first_alert_spend',
  greatest(
    current_setting('test.t10_3.alert_budget')::numeric * 0.5
      - (
        select coalesce(sum(coalesce(event.cost_usd, 0)), 0)
        from public.ai_usage_events as event
        where event.created_at >= current_setting('test.t10_3.current_month')::date
            ::timestamp without time zone at time zone 'America/Sao_Paulo'
          and event.created_at < (
            current_setting('test.t10_3.current_month')::date
              + interval '1 month'
          )::date::timestamp without time zone at time zone 'America/Sao_Paulo'
      ),
    0
  )::text,
  true
);
select set_config(
  'test.t10_3.ai_budget_notifications_before',
  (
    select count(*)::text
    from public.notifications
    where type = 'ai_budget'
  ),
  true
);
select set_config(
  'test.t10_3.active_admin_notifications_before',
  (
    select count(*)::text
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-0000-0000-000000010301'
  ),
  true
);
select set_config(
  'test.t10_3.manager_notifications_before',
  (
    select count(*)::text
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-0000-0000-000000010302'
  ),
  true
);
select set_config(
  'test.t10_3.inactive_admin_notifications_before',
  (
    select count(*)::text
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-0000-0000-000000010304'
  ),
  true
);

update public.cost_settings
set ai_budget_usd = current_setting('test.t10_3.alert_budget')::numeric,
    budget_alert_month = null
where id = 1;

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'ai_budget'
  ),
  current_setting('test.t10_3.ai_budget_notifications_before')::integer,
  'below-threshold monthly spend does not notify'
);

insert into public.ai_usage_events (
  purpose,
  mode,
  model,
  cost_usd,
  price_version
)
values (
  'test_reply',
  'test',
  'gpt-4.1-mini',
  current_setting('test.t10_3.first_alert_spend')::numeric,
  '2026-12-13'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'ai_budget'
  ),
  current_setting('test.t10_3.ai_budget_notifications_before')::integer,
  'spend below 80 percent does not create an alert'
);

insert into public.ai_usage_events (
  purpose,
  mode,
  model,
  cost_usd,
  price_version
)
values (
  'test_reply',
  'test',
  'gpt-4.1-mini',
  current_setting('test.t10_3.alert_budget')::numeric * 0.31,
  '2026-12-13'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'ai_budget'
  ),
  current_setting('test.t10_3.ai_budget_notifications_before')::integer
    + (
      select count(*)::integer
      from public.profiles
      where role_key = 'admin'
        and active
    ),
  'crossing 80 percent creates one notification per active admin'
);
select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-0000-0000-000000010301'
  ),
  current_setting('test.t10_3.active_admin_notifications_before')::integer + 1,
  'active admin receives the budget notification'
);
select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-0000-0000-000000010302'
  ),
  current_setting('test.t10_3.manager_notifications_before')::integer,
  'managers do not receive the budget notification'
);
select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-0000-0000-000000010304'
  ),
  current_setting('test.t10_3.inactive_admin_notifications_before')::integer,
  'inactive admins do not receive the budget notification'
);
select is(
  (
    select budget_alert_month
    from public.cost_settings
    where id = 1
  ),
  current_setting('test.t10_3.current_month')::date,
  'budget alert month is recorded after notification'
);
select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-0000-0000-000000010301'
      and title = 'IA usou 80% do limite mensal'
      and link = '/painel'
  ),
  current_setting('test.t10_3.active_admin_notifications_before')::integer + 1,
  'budget notification uses the dashboard title and link'
);
select ok(
  exists (
    select 1
    from public.notifications
    where type = 'ai_budget'
      and user_id = '00000000-0000-0000-0000-000000010301'
      and body like (
        'US$ % de US$ % em ' || (array[
          'janeiro',
          'fevereiro',
          'março',
          'abril',
          'maio',
          'junho',
          'julho',
          'agosto',
          'setembro',
          'outubro',
          'novembro',
          'dezembro'
        ])[extract(
          month from current_setting('test.t10_3.current_month')::date
        )::integer]
      )
  ),
  'budget notification includes a localized month name'
);

insert into public.ai_usage_events (
  purpose,
  mode,
  model,
  cost_usd,
  price_version
)
values (
  'reply',
  'live',
  'gpt-4.1-mini',
  1,
  '2026-12-13'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'ai_budget'
  ),
  current_setting('test.t10_3.ai_budget_notifications_before')::integer
    + (
      select count(*)::integer
      from public.profiles
      where role_key = 'admin'
        and active
    ),
  'additional usage in the same month does not alert again'
);

update public.cost_settings
set budget_alert_month =
  (current_setting('test.t10_3.current_month')::date - interval '1 month')::date
where id = 1;

insert into public.ai_usage_events (
  purpose,
  mode,
  model,
  cost_usd,
  price_version
)
values (
  'test_reply',
  'test',
  'gpt-4.1-mini',
  1,
  '2026-12-13'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'ai_budget'
  ),
  current_setting('test.t10_3.ai_budget_notifications_before')::integer
    + 2 * (
      select count(*)::integer
      from public.profiles
      where role_key = 'admin'
        and active
    ),
  'a new month can alert again when the previous month already alerted'
);
select is(
  (
    select budget_alert_month
    from public.cost_settings
    where id = 1
  ),
  current_setting('test.t10_3.current_month')::date,
  'the renewed alert records the new month'
);

select * from finish();
rollback;
