-- D-106: live AI follow-up drafts count as AI reply cost and conversations in the CRM costs breakdown.
create or replace function public.crm_costs_summary(
  p_month date,
  p_include_demo boolean default true
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_timezone text;
  v_current_month date;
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
  v_frozen boolean := false;
  v_snapshot public.monthly_cost_snapshots%rowtype;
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
  v_current_month := date_trunc(
    'month',
    now() at time zone v_timezone
  )::date;

  v_range_start := p_month::timestamp without time zone
    at time zone v_timezone;
  v_range_end := (p_month + interval '1 month')::date
    ::timestamp without time zone at time zone v_timezone;

  if p_month < v_current_month then
    select snapshot.*
    into v_snapshot
    from public.monthly_cost_snapshots as snapshot
    where snapshot.month = p_month;

    v_frozen := v_snapshot.month is not null;
  end if;

  if v_frozen then
    v_usd_brl_rate := v_snapshot.usd_brl_rate;
    v_ai_budget_usd := v_snapshot.ai_budget_usd;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id',
            '00000000-0000-4000-8000-'
              || substr(
                md5(v_snapshot.month::text || ':' || item.ordinality::text),
                1,
                12
              ),
          'name', item.value ->> 'label',
          'amount', (item.value ->> 'amount')::numeric,
          'currency', item.value ->> 'currency'
        )
        order by item.ordinality
      ),
      '[]'::jsonb
    )
    into v_fixed
    from jsonb_array_elements(v_snapshot.fixed_costs)
      with ordinality as item(value, ordinality);
  else
    select settings.usd_brl_rate, settings.ai_budget_usd
    into v_usd_brl_rate, v_ai_budget_usd
    from public.cost_settings as settings
    where settings.id = 1;

    select coalesce(
      jsonb_agg(
        jsonb_build_object(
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
  end if;

  select
    coalesce(
      sum(event.cost_usd) filter (
        where event.purpose in (
          'reply'::public.ai_usage_purpose,
          'follow_up'::public.ai_usage_purpose
        )
          and event.mode = 'live'::public.ai_mode
      ),
      0
    ),
    count(distinct event.conversation_id) filter (
      where event.purpose in (
        'reply'::public.ai_usage_purpose,
        'follow_up'::public.ai_usage_purpose
      )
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
  where (coalesce(p_include_demo, true) or not event.is_demo)
    and event.created_at >= v_range_start
    and event.created_at < v_range_end;

  return jsonb_build_object(
    'month', p_month,
    'frozen', v_frozen,
    'usd_brl_rate', v_usd_brl_rate,
    'ai_budget_usd', v_ai_budget_usd,
    'ai', jsonb_build_object(
      'reply', jsonb_build_object(
        'cost_usd', v_reply_cost,
        'conversations', v_reply_conversations
      ),
      'transcription', jsonb_build_object(
        'cost_usd', v_transcription_cost,
        'minutes', v_transcription_minutes
      ),
      'test', jsonb_build_object(
        'cost_usd', v_test_cost
      ),
      'total_usd', v_total_cost,
      'unpriced_calls', v_unpriced_calls
    ),
    'fixed', v_fixed
  );
end;
$$;
