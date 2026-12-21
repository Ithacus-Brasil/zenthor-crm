create or replace function public.dashboard_metrics(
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
    qualification_events as materialized (
      select
        activity.contact_id,
        pg_catalog.min(activity.created_at) as qualified_at
      from stage_activities as activity
      join lead_contacts as contact
        on contact.id = activity.contact_id
      where activity.system_kind = 'qualified'::public.stage_system_kind
      group by activity.contact_id

      union all

      select
        contact.id as contact_id,
        contact.stage_entered_at as qualified_at
      from lead_contacts as contact
      join public.pipeline_stages as current_stage
        on current_stage.id = contact.stage_id
      where current_stage.system_kind = 'qualified'::public.stage_system_kind
        and contact.stage_entered_at is not null
        and not exists (
          select 1
          from stage_activities as activity
          where activity.contact_id = contact.id
            and activity.system_kind = 'qualified'::public.stage_system_kind
        )
    ),
    qualified_responses as materialized (
      select
        event.contact_id,
        event.qualified_at,
        contact.assignee_user_id,
        (
          select pg_catalog.min(
            coalesce(message.wa_timestamp, message.created_at)
          )
          from public.conversations as conversation
          join public.messages as message
            on message.conversation_id = conversation.id
          where conversation.contact_id = event.contact_id
            and (
              coalesce(p_include_demo, true)
              or (
                not conversation.is_demo
                and not message.is_demo
              )
            )
            and message.direction = 'out'::public.message_direction
            and message.status <> 'failed'::public.message_status
            and message.sender_kind = 'user'::public.sender_kind
            and coalesce(message.wa_timestamp, message.created_at)
              >= event.qualified_at
        ) as first_reply_at
      from qualification_events as event
      join lead_contacts as contact
        on contact.id = event.contact_id
      where event.qualified_at >= v_range_start
        and event.qualified_at < v_range_end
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
            and contact.created_at >= v_range_start
            and contact.created_at < v_range_end
            and contact.handoff_at is not null
            and not contact.qualification_incomplete
        ) as qualified,
        (
          select pg_catalog.count(*)
          from lead_contacts as contact
          where contact.assignee_user_id = profile.id
            and contact.created_at >= v_range_start
            and contact.created_at < v_range_end
            and exists (
              select 1
              from qualification_events as event
              where event.contact_id = contact.id
            )
        ) as reached_qualified,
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
          select pg_catalog.round(
            pg_catalog.avg(
              extract(epoch from response.first_reply_at - response.qualified_at)
            ),
            0
          )
          from qualified_responses as response
          where response.assignee_user_id = profile.id
            and response.first_reply_at is not null
        ) as response_avg_seconds,
        (
          select pg_catalog.count(*)
          from qualified_responses as response
          where response.assignee_user_id = profile.id
            and response.first_reply_at is not null
        ) as response_answered,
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
    'qualification', pg_catalog.jsonb_build_object(
      'leads', (
        select pg_catalog.count(*)
        from cohort_leads
      ),
      'qualified', (
        select pg_catalog.count(*)
        from cohort_leads as contact
        where exists (
          select 1
          from qualification_events as event
          where event.contact_id = contact.id
        )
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
    'qualified_response', (
      select pg_catalog.jsonb_build_object(
        'answered', pg_catalog.count(*) filter (
          where response.first_reply_at is not null
        ),
        'pending', pg_catalog.count(*) filter (
          where response.first_reply_at is null
        ),
        'avg_seconds', pg_catalog.round(
          pg_catalog.avg(
            extract(epoch from response.first_reply_at - response.qualified_at)
          ),
          0
        )
      )
      from qualified_responses as response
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
            'qualified', seller.qualified,
            'reached_qualified', seller.reached_qualified,
            'response_avg_seconds', seller.response_avg_seconds,
            'response_answered', seller.response_answered,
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
        or seller.response_answered > 0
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
