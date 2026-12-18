create or replace function public.has_demo_data()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.contacts as contact
    where contact.is_demo
  )
$$;

revoke all on function public.has_demo_data()
from public, anon;
grant execute on function public.has_demo_data()
to authenticated;

drop function public.dashboard_metrics(date, date);

create function public.dashboard_metrics(
  p_from date,
  p_to date,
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
  v_scope uuid;
  v_days integer;
  v_range_start timestamptz;
  v_range_end timestamptz;
  v_previous_start timestamptz;
  v_previous_end timestamptz;
  v_last_90_start timestamptz;
  v_result jsonb;
begin
  if p_from is null
    or p_to is null
    or p_from > p_to
    or p_to - p_from + 1 > 366
  then
    raise exception using
      errcode = '22023',
      message = 'Dashboard date range must be non-null, ordered, and at most 366 days';
  end if;

  v_scope := case
    when public.has_permission('dashboard.view_all') then null::uuid
    else auth.uid()
  end;

  select settings.timezone
  into v_timezone
  from public.store_settings as settings
  where settings.id = 1;

  v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');
  v_days := p_to - p_from + 1;
  v_range_start := p_from::timestamp without time zone
    at time zone v_timezone;
  v_range_end := (p_to + 1)::timestamp without time zone
    at time zone v_timezone;
  v_previous_start := (p_from - v_days)::timestamp without time zone
    at time zone v_timezone;
  v_previous_end := p_from::timestamp without time zone
    at time zone v_timezone;
  v_last_90_start := (p_to + 1 - 90)::timestamp without time zone
    at time zone v_timezone;

  with
    lead_contacts as materialized (
      select contact.*
      from public.contacts as contact
      where (coalesce(p_include_demo, true) or not contact.is_demo)
        and (
          v_scope is null
          or contact.assignee_user_id = v_scope
        )
        and (
          not exists (
            select 1
            from public.conversations as other_conversation
            where other_conversation.contact_id = contact.id
              and other_conversation.inbox = 'other'::public.inbox_kind
              and (
                coalesce(p_include_demo, true)
                or not other_conversation.is_demo
              )
          )
          or exists (
            select 1
            from public.conversations as sales_conversation
            where sales_conversation.contact_id = contact.id
              and sales_conversation.inbox = 'sales'::public.inbox_kind
              and (
                coalesce(p_include_demo, true)
                or not sales_conversation.is_demo
              )
          )
        )
    ),
    cohort_leads as materialized (
      select contact.*
      from lead_contacts as contact
      where contact.created_at >= v_range_start
        and contact.created_at < v_range_end
    ),
    previous_leads as materialized (
      select contact.*
      from lead_contacts as contact
      where contact.created_at >= v_previous_start
        and contact.created_at < v_previous_end
    ),
    scoped_visits as materialized (
      select visit.*
      from public.visits as visit
      where (coalesce(p_include_demo, true) or not visit.is_demo)
        and (
          v_scope is null
          or visit.seller_id = v_scope
        )
    ),
    scoped_sales as materialized (
      select sale.*
      from public.sales as sale
      where (coalesce(p_include_demo, true) or not sale.is_demo)
        and sale.reverted_at is null
        and (
          v_scope is null
          or sale.seller_id = v_scope
        )
    ),
    stage_activities as materialized (
      select
        activity.contact_id,
        activity.created_at,
        stage.system_kind
      from public.activities as activity
      join public.pipeline_stages as stage
        on stage.id::text = (activity.payload ->> 'to_stage_id')
      where activity.type = 'stage_changed'::public.activity_type
        and (coalesce(p_include_demo, true) or not activity.is_demo)
    ),
    ai_handled_contacts as materialized (
      select activity.contact_id
      from public.activities as activity
      where activity.type = 'ai_handoff'::public.activity_type
        and (coalesce(p_include_demo, true) or not activity.is_demo)

      union

      select activity.contact_id
      from stage_activities as activity
      where activity.system_kind = 'ai_handling'::public.stage_system_kind
    ),
    lost_contacts as materialized (
      select
        contact.lost_reason_id,
        contact.model_interest_id
      from public.contacts as contact
      join public.pipeline_stages as stage
        on stage.id = contact.stage_id
      where (coalesce(p_include_demo, true) or not contact.is_demo)
        and stage.system_kind = 'lost'::public.stage_system_kind
        and contact.lost_at >= v_range_start
        and contact.lost_at < v_range_end
        and (
          v_scope is null
          or contact.assignee_user_id = v_scope
        )
    ),
    source_counts as (
      select
        contact.source_type,
        contact.source_detail_id,
        source_detail.label,
        pg_catalog.count(*) as row_count
      from cohort_leads as contact
      left join public.source_details as source_detail
        on source_detail.id = contact.source_detail_id
        and source_detail.source_type = contact.source_type
      group by
        contact.source_type,
        contact.source_detail_id,
        source_detail.label
    ),
    response_times as (
      select extract(
        epoch from contact.first_response_at - contact.first_inbound_at
      ) as seconds
      from lead_contacts as contact
      where contact.first_inbound_at >= v_range_start
        and contact.first_inbound_at < v_range_end
        and contact.first_response_at is not null
    ),
    seller_metrics as (
      select
        profile.id as user_id,
        profile.full_name as name,
        (
          select pg_catalog.count(*)
          from lead_contacts as contact
          where contact.assignee_user_id = profile.id
            and contact.created_at >= v_range_start
            and contact.created_at < v_range_end
        ) as leads,
        (
          select pg_catalog.count(*)
          from lead_contacts as contact
          where contact.assignee_user_id = profile.id
            and exists (
              select 1
              from public.conversations as conversation
              join public.messages as message
                on message.conversation_id = conversation.id
              where conversation.contact_id = contact.id
                and (
                  coalesce(p_include_demo, true)
                  or (
                    not conversation.is_demo
                    and not message.is_demo
                  )
                )
                and message.direction = 'in'::public.message_direction
                and coalesce(message.wa_timestamp, message.created_at) >= v_range_start
                and coalesce(message.wa_timestamp, message.created_at) < v_range_end
            )
        ) as active_conversations,
        (
          select pg_catalog.count(distinct visit.contact_id)
          from scoped_visits as visit
          where visit.seller_id = profile.id
            and visit.created_at >= v_range_start
            and visit.created_at < v_range_end
        ) as visits,
        (
          select pg_catalog.count(*)
          from scoped_sales as sale
          where sale.seller_id = profile.id
            and sale.sold_at >= v_range_start
            and sale.sold_at < v_range_end
        ) as sales
      from public.profiles as profile
      where profile.active
        and (
          v_scope is null
          or profile.id = v_scope
        )
    )
  select pg_catalog.jsonb_build_object(
    'range', pg_catalog.jsonb_build_object(
      'from', pg_catalog.to_char(
        p_from::timestamp without time zone,
        'YYYY-MM-DD'
      ),
      'to', pg_catalog.to_char(
        p_to::timestamp without time zone,
        'YYYY-MM-DD'
      )
    ),
    'scoped', v_scope is not null,
    'leads', pg_catalog.jsonb_build_object(
      'count', (
        select pg_catalog.count(*)
        from cohort_leads
      ),
      'previous_count', (
        select pg_catalog.count(*)
        from previous_leads
      )
    ),
    'leads_by_source', (
      select coalesce(
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'source_type', source_count.source_type,
            'source_detail_id', source_count.source_detail_id,
            'label', source_count.label,
            'count', source_count.row_count
          )
          order by source_count.row_count desc, source_count.label asc
        ),
        '[]'::jsonb
      )
      from source_counts as source_count
    ),
    'first_response', (
      select pg_catalog.jsonb_build_object(
        'count', pg_catalog.count(*),
        'median_seconds', pg_catalog.round(
          (
            pg_catalog.percentile_cont(0.5)
              within group (order by response.seconds::double precision)
          )::numeric,
          0
        ),
        'avg_seconds', pg_catalog.round(
          pg_catalog.avg(response.seconds),
          0
        )
      )
      from response_times as response
    ),
    'funnel', (
      select pg_catalog.jsonb_build_object(
        'leads', pg_catalog.count(*),
        'qualified', pg_catalog.count(*) filter (
          where contact.handoff_at is not null
            or current_stage.system_kind in (
              'qualified'::public.stage_system_kind,
              'negotiating'::public.stage_system_kind,
              'visit_scheduled'::public.stage_system_kind,
              'attended'::public.stage_system_kind,
              'won'::public.stage_system_kind
            )
            or exists (
              select 1
              from stage_activities as activity
              where activity.contact_id = contact.id
                and activity.system_kind in (
                  'qualified'::public.stage_system_kind,
                  'negotiating'::public.stage_system_kind,
                  'visit_scheduled'::public.stage_system_kind,
                  'attended'::public.stage_system_kind,
                  'won'::public.stage_system_kind
                )
            )
        ),
        'visit_scheduled', pg_catalog.count(*) filter (
          where exists (
            select 1
            from scoped_visits as visit
            where visit.contact_id = contact.id
          )
        ),
        'attended', pg_catalog.count(*) filter (
          where exists (
            select 1
            from scoped_visits as visit
            where visit.contact_id = contact.id
              and visit.status = 'attended'::public.visit_status
          )
        ),
        'won', pg_catalog.count(*) filter (
          where exists (
            select 1
            from scoped_sales as sale
            where sale.contact_id = contact.id
          )
        )
      )
      from cohort_leads as contact
      left join public.pipeline_stages as current_stage
        on current_stage.id = contact.stage_id
    ),
    'visits', pg_catalog.jsonb_build_object(
      'scheduled', (
        select pg_catalog.count(distinct visit.contact_id)
        from scoped_visits as visit
        where visit.created_at >= v_range_start
          and visit.created_at < v_range_end
      ),
      'attended', (
        select pg_catalog.count(*)
        from scoped_visits as visit
        where visit.starts_at >= v_range_start
          and visit.starts_at < v_range_end
          and visit.status = 'attended'::public.visit_status
      ),
      'no_show', (
        select pg_catalog.count(*)
        from scoped_visits as visit
        where visit.starts_at >= v_range_start
          and visit.starts_at < v_range_end
          and visit.status = 'no_show'::public.visit_status
      )
    ),
    'sales', (
      select pg_catalog.jsonb_build_object(
        'count', pg_catalog.count(*),
        'revenue', coalesce(pg_catalog.sum(sale.value), 0::numeric)
      )
      from scoped_sales as sale
      where sale.sold_at >= v_range_start
        and sale.sold_at < v_range_end
    ),
    'target', pg_catalog.jsonb_build_object(
      'sales_target', (
        select target.sales_target
        from public.monthly_targets as target
        where target.month = pg_catalog.date_trunc(
          'month',
          p_to::timestamp without time zone
        )::date
      ),
      'revenue_target', (
        select target.revenue_target
        from public.monthly_targets as target
        where target.month = pg_catalog.date_trunc(
          'month',
          p_to::timestamp without time zone
        )::date
      )
    ),
    'visit_to_sale', pg_catalog.jsonb_build_object(
      'attended', (
        select pg_catalog.count(distinct visit.contact_id)
        from scoped_visits as visit
        where visit.status = 'attended'::public.visit_status
          and visit.starts_at >= v_range_start
          and visit.starts_at < v_range_end
      ),
      'won', (
        select pg_catalog.count(distinct visit.contact_id)
        from scoped_visits as visit
        where visit.status = 'attended'::public.visit_status
          and visit.starts_at >= v_range_start
          and visit.starts_at < v_range_end
          and exists (
            select 1
            from scoped_sales as sale
            where sale.contact_id = visit.contact_id
              and (sale.sold_at at time zone v_timezone)::date
                >= (visit.starts_at at time zone v_timezone)::date
          )
      ),
      'last_90_days', pg_catalog.jsonb_build_object(
        'attended', (
          select pg_catalog.count(distinct visit.contact_id)
          from scoped_visits as visit
          where visit.status = 'attended'::public.visit_status
            and visit.starts_at >= v_last_90_start
            and visit.starts_at < v_range_end
        ),
        'won', (
          select pg_catalog.count(distinct visit.contact_id)
          from scoped_visits as visit
          where visit.status = 'attended'::public.visit_status
            and visit.starts_at >= v_last_90_start
            and visit.starts_at < v_range_end
            and exists (
              select 1
              from scoped_sales as sale
              where sale.contact_id = visit.contact_id
                and (sale.sold_at at time zone v_timezone)::date
                  >= (visit.starts_at at time zone v_timezone)::date
            )
        )
      )
    ),
    'forecast_base', pg_catalog.jsonb_build_object(
      'current', pg_catalog.jsonb_build_object(
        'leads', (
          select pg_catalog.count(*)
          from cohort_leads
        ),
        'visits', (
          select pg_catalog.count(distinct visit.contact_id)
          from scoped_visits as visit
          where visit.created_at >= v_range_start
            and visit.created_at < v_range_end
        ),
        'negotiations', (
          select pg_catalog.count(distinct activity.contact_id)
          from stage_activities as activity
          join lead_contacts as contact
            on contact.id = activity.contact_id
          where activity.system_kind = 'negotiating'::public.stage_system_kind
            and activity.created_at >= v_range_start
            and activity.created_at < v_range_end
        ),
        'sales', (
          select pg_catalog.count(*)
          from scoped_sales as sale
          where sale.sold_at >= v_range_start
            and sale.sold_at < v_range_end
        )
      ),
      'last_90_days', pg_catalog.jsonb_build_object(
        'leads', (
          select pg_catalog.count(*)
          from lead_contacts as contact
          where contact.created_at >= v_last_90_start
            and contact.created_at < v_range_end
        ),
        'visits', (
          select pg_catalog.count(distinct visit.contact_id)
          from scoped_visits as visit
          where visit.created_at >= v_last_90_start
            and visit.created_at < v_range_end
        ),
        'negotiations', (
          select pg_catalog.count(distinct activity.contact_id)
          from stage_activities as activity
          join lead_contacts as contact
            on contact.id = activity.contact_id
          where activity.system_kind = 'negotiating'::public.stage_system_kind
            and activity.created_at >= v_last_90_start
            and activity.created_at < v_range_end
        ),
        'sales', (
          select pg_catalog.count(*)
          from scoped_sales as sale
          where sale.sold_at >= v_last_90_start
            and sale.sold_at < v_range_end
        )
      )
    ),
    'losses_by_reason', (
      select coalesce(
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'lost_reason_id', loss.lost_reason_id,
            'label', reason.label,
            'count', loss.row_count
          )
          order by loss.row_count desc
        ),
        '[]'::jsonb
      )
      from (
        select
          contact.lost_reason_id,
          pg_catalog.count(*) as row_count
        from lost_contacts as contact
        group by contact.lost_reason_id
      ) as loss
      left join public.lost_reasons as reason
        on reason.id = loss.lost_reason_id
    ),
    'losses_by_model', (
      select coalesce(
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'product_id', loss.model_interest_id,
            'label', case
              when product.id is null then null
              else product.brand || ' ' || product.model
                || case
                  when product.version is null then ''
                  else ' ' || product.version
                end
            end,
            'count', loss.row_count
          )
          order by loss.row_count desc
        ),
        '[]'::jsonb
      )
      from (
        select
          contact.model_interest_id,
          pg_catalog.count(*) as row_count
        from lost_contacts as contact
        group by contact.model_interest_id
      ) as loss
      left join public.products as product
        on product.id = loss.model_interest_id
    ),
    'sellers', (
      select coalesce(
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'user_id', seller.user_id,
            'name', seller.name,
            'leads', seller.leads,
            'active_conversations', seller.active_conversations,
            'visits', seller.visits,
            'sales', seller.sales
          )
          order by seller.sales desc, seller.leads desc, seller.name asc
        ),
        '[]'::jsonb
      )
      from seller_metrics as seller
      where seller.leads > 0
        or seller.active_conversations > 0
        or seller.visits > 0
        or seller.sales > 0
    ),
    'ai', case
      when v_scope is not null then null
      else pg_catalog.jsonb_build_object(
        'handled', (
          select pg_catalog.count(*)
          from cohort_leads as contact
          where exists (
            select 1
            from ai_handled_contacts as handled
            where handled.contact_id = contact.id
          )
        ),
        'handed_off', (
          select pg_catalog.count(*)
          from cohort_leads as contact
          where contact.handoff_at is not null
        ),
        'qualified', (
          select pg_catalog.count(*)
          from cohort_leads as contact
          where contact.handoff_at is not null
            and not contact.qualification_incomplete
        ),
        'visits', (
          select pg_catalog.count(distinct visit.contact_id)
          from scoped_visits as visit
          where visit.created_by_kind = 'ai'::public.visit_created_by_kind
            and visit.created_at >= v_range_start
            and visit.created_at < v_range_end
        ),
        'median_seconds_to_handoff', (
          select pg_catalog.round(
            (
              pg_catalog.percentile_cont(0.5)
                within group (
                  order by extract(
                    epoch from contact.handoff_at - contact.first_inbound_at
                  )::double precision
                )
            )::numeric,
            0
          )
          from cohort_leads as contact
          where contact.handoff_at is not null
            and contact.first_inbound_at is not null
        )
      )
    end
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.dashboard_metrics(date, date, boolean)
from public, anon, service_role;
grant execute on function public.dashboard_metrics(date, date, boolean)
to authenticated;

drop function public.crm_costs_summary(date);

create function public.crm_costs_summary(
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
  where (coalesce(p_include_demo, true) or not event.is_demo)
    and event.created_at >= v_range_start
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

revoke all on function public.crm_costs_summary(date, boolean)
from public, anon;
grant execute on function public.crm_costs_summary(date, boolean)
to authenticated;
