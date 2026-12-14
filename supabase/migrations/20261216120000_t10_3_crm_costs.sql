insert into public.permissions (key, description)
values ('costs.manage', 'Manage CRM costs')
on conflict (key) do nothing;

insert into public.role_permissions (role_key, permission_key)
values ('admin', 'costs.manage')
on conflict (role_key, permission_key) do nothing;

alter type public.notification_type add value 'ai_budget';

create table public.cost_settings (
  id smallint primary key default 1 check (id = 1),
  usd_brl_rate numeric(8, 4) not null default 5.40
    constraint cost_settings_usd_brl_rate_positive check (usd_brl_rate > 0),
  ai_budget_usd numeric(10, 2) not null default 30
    constraint cost_settings_ai_budget_positive check (ai_budget_usd > 0),
  budget_alert_month date
    constraint cost_settings_budget_alert_month_first_day check (
      budget_alert_month is null or extract(day from budget_alert_month) = 1
    ),
  updated_at timestamptz not null default pg_catalog.now(),
  updated_by uuid references public.profiles (id) on delete set null
    default auth.uid()
);

insert into public.cost_settings (id)
values (1)
on conflict (id) do nothing;

create table public.fixed_costs (
  id uuid primary key default gen_random_uuid(),
  name text not null
    constraint fixed_costs_name_valid check (
      pg_catalog.char_length(pg_catalog.btrim(name)) between 1 and 80
    ),
  amount numeric(12, 2) not null
    constraint fixed_costs_amount_nonnegative check (amount >= 0),
  currency text not null
    constraint fixed_costs_currency_valid check (currency in ('BRL', 'USD')),
  sort_order integer not null default 0,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create trigger cost_settings_set_updated_at
before update on public.cost_settings
for each row
execute function public.set_updated_at();

create trigger fixed_costs_set_updated_at
before update on public.fixed_costs
for each row
execute function public.set_updated_at();

create trigger cost_settings_audit_row_change
after insert or update or delete on public.cost_settings
for each row
execute function public.audit_row_change();

create trigger fixed_costs_audit_row_change
after insert or update or delete on public.fixed_costs
for each row
execute function public.audit_row_change();

alter table public.cost_settings enable row level security;
alter table public.fixed_costs enable row level security;

revoke all on public.cost_settings, public.fixed_costs
from public, anon, authenticated;

grant select, insert, update on public.cost_settings to authenticated;
grant select, insert, update, delete on public.fixed_costs to authenticated;
grant all on public.cost_settings, public.fixed_costs to service_role;
grant all on public.cost_settings, public.fixed_costs to service_role;

create policy cost_settings_select_authorized
on public.cost_settings
for select
to authenticated
using (public.has_permission('costs.manage'));

create policy cost_settings_insert_authorized
on public.cost_settings
for insert
to authenticated
with check (public.has_permission('costs.manage'));

create policy cost_settings_update_authorized
on public.cost_settings
for update
to authenticated
using (public.has_permission('costs.manage'))
with check (public.has_permission('costs.manage'));

create policy fixed_costs_select_authorized
on public.fixed_costs
for select
to authenticated
using (public.has_permission('costs.manage'));

create policy fixed_costs_insert_authorized
on public.fixed_costs
for insert
to authenticated
with check (public.has_permission('costs.manage'));

create policy fixed_costs_update_authorized
on public.fixed_costs
for update
to authenticated
using (public.has_permission('costs.manage'))
with check (public.has_permission('costs.manage'));

create policy fixed_costs_delete_authorized
on public.fixed_costs
for delete
to authenticated
using (public.has_permission('costs.manage'));

create or replace function public.ai_usage_budget_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_month date;
  v_alert_month date;
  v_budget numeric(10, 2);
  v_spent numeric;
  v_month_names text[] := array[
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
  ];
begin
  begin
    select coalesce(settings.timezone, 'America/Sao_Paulo')
    into v_timezone
    from public.store_settings as settings
    where settings.id = 1;

    v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');
    v_month := pg_catalog.date_trunc(
      'month',
      pg_catalog.now() at time zone v_timezone
    )::date;

    select settings.budget_alert_month
    into v_alert_month
    from public.cost_settings as settings
    where settings.id = 1;

    if v_alert_month = v_month then
      return new;
    end if;

    select settings.ai_budget_usd, settings.budget_alert_month
    into v_budget, v_alert_month
    from public.cost_settings as settings
    where settings.id = 1
    for update;

    if v_budget is null or v_alert_month = v_month then
      return new;
    end if;

    select coalesce(sum(coalesce(event.cost_usd, 0)), 0)
    into v_spent
    from public.ai_usage_events as event
    where event.created_at >= v_month::timestamp without time zone
        at time zone v_timezone
      and event.created_at < (v_month + interval '1 month')::date
        ::timestamp without time zone at time zone v_timezone;

    if v_spent >= v_budget * 0.8 then
      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link
      )
      select
        profile.id,
        'ai_budget'::public.notification_type,
        'IA usou 80% do limite mensal',
        'US$ ' || pg_catalog.to_char(v_spent, 'FM999999999999999990.00')
          || ' de US$ '
          || pg_catalog.to_char(v_budget, 'FM999999999999999990.00')
          || ' em ' || v_month_names[extract(month from v_month)::integer],
        '/painel'
      from public.profiles as profile
      where profile.role_key = 'admin'
        and profile.active;

      update public.cost_settings
      set budget_alert_month = v_month
      where id = 1;
    end if;
  exception
    when others then
      return new;
  end;

  return new;
end;
$$;

revoke all on function public.ai_usage_budget_alert()
from public, anon, authenticated;

create trigger ai_usage_budget_alert_after_insert
after insert on public.ai_usage_events
for each row
execute function public.ai_usage_budget_alert();

create or replace function public.crm_costs_summary(p_month date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_timezone text;
  v_range_start timestamptz;
  v_range_end timestamptz;
  v_usd_brl_rate numeric(8, 4);
  v_ai_budget_usd numeric(10, 2);
  v_reply_cost numeric;
  v_reply_conversations bigint;
  v_transcription_cost numeric;
  v_transcription_minutes numeric;
  v_test_cost numeric;
  v_total_cost numeric;
  v_unpriced_calls bigint;
  v_fixed jsonb;
begin
  if not public.has_permission('costs.manage') then
    raise exception using
      errcode = '42501',
      message = 'Insufficient permission to view CRM costs';
  end if;

  if p_month is null or extract(day from p_month) <> 1 then
    raise exception using
      errcode = '22023',
      message = 'Month must be the first day of a calendar month';
  end if;

  select coalesce(settings.timezone, 'America/Sao_Paulo')
  into v_timezone
  from public.store_settings as settings
  where settings.id = 1;
  v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');

  v_range_start := p_month::timestamp without time zone at time zone v_timezone;
  v_range_end := (p_month + interval '1 month')::date
    ::timestamp without time zone at time zone v_timezone;

  select settings.usd_brl_rate, settings.ai_budget_usd
  into v_usd_brl_rate, v_ai_budget_usd
  from public.cost_settings as settings
  where settings.id = 1;

  select
    coalesce(
      sum(event.cost_usd) filter (
        where event.purpose = 'reply'::public.ai_usage_purpose
          and event.mode = 'live'::public.ai_mode
      ),
      0
    ),
    count(distinct event.conversation_id) filter (
      where event.purpose = 'reply'::public.ai_usage_purpose
        and event.mode = 'live'::public.ai_mode
    ),
    coalesce(
      sum(event.cost_usd) filter (
        where event.purpose in (
          'transcription_auto'::public.ai_usage_purpose,
          'transcription_on_demand'::public.ai_usage_purpose
        )
      ),
      0
    ),
    round(
      coalesce(
        sum(event.audio_seconds) filter (
          where event.purpose in (
            'transcription_auto'::public.ai_usage_purpose,
            'transcription_on_demand'::public.ai_usage_purpose
          )
        ),
        0
      ) / 60,
      1
    ),
    coalesce(
      sum(event.cost_usd) filter (
        where event.purpose = 'test_reply'::public.ai_usage_purpose
      ),
      0
    ),
    coalesce(sum(coalesce(event.cost_usd, 0)), 0),
    count(*) filter (where event.cost_usd is null)
  into
    v_reply_cost,
    v_reply_conversations,
    v_transcription_cost,
    v_transcription_minutes,
    v_test_cost,
    v_total_cost,
    v_unpriced_calls
  from public.ai_usage_events as event
  where event.created_at >= v_range_start
    and event.created_at < v_range_end;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', cost.id,
        'name', cost.name,
        'amount', cost.amount,
        'currency', cost.currency
      )
      order by cost.sort_order, cost.name
    ),
    '[]'::jsonb
  )
  into v_fixed
  from public.fixed_costs as cost;

  return pg_catalog.jsonb_build_object(
    'month', p_month,
    'usd_brl_rate', v_usd_brl_rate,
    'ai_budget_usd', v_ai_budget_usd,
    'ai', pg_catalog.jsonb_build_object(
      'reply', pg_catalog.jsonb_build_object(
        'cost_usd', v_reply_cost,
        'conversations', v_reply_conversations
      ),
      'transcription', pg_catalog.jsonb_build_object(
        'cost_usd', v_transcription_cost,
        'minutes', v_transcription_minutes
      ),
      'test', pg_catalog.jsonb_build_object(
        'cost_usd', v_test_cost
      ),
      'total_usd', v_total_cost,
      'unpriced_calls', v_unpriced_calls
    ),
    'fixed', v_fixed
  );
end;
$$;

revoke all on function public.crm_costs_summary(date)
from public, anon;
grant execute on function public.crm_costs_summary(date)
to authenticated;
