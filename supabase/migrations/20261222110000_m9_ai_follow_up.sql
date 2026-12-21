alter table public.automation_messages
add column ai_written boolean not null default false;

alter type public.ai_usage_purpose add value 'follow_up';

create or replace function public.set_automation_ai_written(
  p_code public.automation_code,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('templates.edit') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to edit automation messages';
  end if;

  if p_code is distinct from 'M9'::public.automation_code
    or p_enabled is null
  then
    raise exception using
      errcode = '22023',
      message = 'Only M9 AI writing can be updated';
  end if;

  update public.automation_messages
  set ai_written = p_enabled,
      updated_by = auth.uid(),
      updated_at = pg_catalog.now()
  where code = 'M9'::public.automation_code;
end;
$$;

revoke all on function public.set_automation_ai_written(
  public.automation_code,
  boolean
) from public, anon, authenticated;

grant execute on function public.set_automation_ai_written(
  public.automation_code,
  boolean
) to authenticated;

create or replace function public.process_follow_ups(
  p_now timestamptz default pg_catalog.now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result_post_visit integer := 0;
  result_runs_started integer := 0;
  result_steps_created integer := 0;
  result_runs_stopped integer := 0;
  result_lost integer := 0;
  global_enabled boolean;
  store_timezone text;
  local_today date;
  m7_record public.automation_messages%rowtype;
  m9_record public.automation_messages%rowtype;
  m7_days_after integer;
  m7_at time;
  m9_days integer[];
  target_contact_id uuid;
  visit_record public.visits%rowtype;
  contact_record public.contacts%rowtype;
  run_record public.cadence_runs%rowtype;
  stage_kind public.stage_system_kind;
  due_date date;
  due_at timestamptz;
  scheduled_visit boolean;
  current_step integer;
  affected_rows integer;
  created_task_id uuid;
  lost_reason_id uuid;
  lost_reason_active boolean;
  lost_due_at timestamptz;
begin
  select settings.automations_enabled
  into global_enabled
  from public.app_settings as settings
  where settings.id = 1;

  if not coalesce(global_enabled, true) then
    return pg_catalog.jsonb_build_object(
      'post_visit_created', 0,
      'runs_started', 0,
      'steps_created', 0,
      'runs_stopped', 0,
      'lost', 0
    );
  end if;

  select coalesce(settings.timezone, 'America/Sao_Paulo')
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;
  store_timezone := coalesce(store_timezone, 'America/Sao_Paulo');
  local_today := (p_now at time zone store_timezone)::date;

  select message.*
  into m7_record
  from public.automation_messages as message
  where message.code = 'M7'::public.automation_code;

  if coalesce(m7_record.enabled, false) then
    m7_days_after := (m7_record.timing ->> 'days_after')::integer;
    m7_at := (m7_record.timing ->> 'at')::time;

    for visit_record in
      select visit.*
      from public.visits as visit
      join public.contacts as contact
        on contact.id = visit.contact_id
      where visit.status = 'attended'::public.visit_status
        and contact.is_demo = false
        and (
          (p_now at time zone store_timezone)::date
          - (
            (visit.starts_at at time zone store_timezone)::date
            + m7_days_after
          )
        ) between 0 and 3
      order by visit.contact_id, visit.id
    loop
      select contact.*
      into contact_record
      from public.contacts as contact
      where contact.id = visit_record.contact_id
        and contact.is_demo = false
      for update skip locked;

      if not found then
        continue;
      end if;

      select visit.*
      into visit_record
      from public.visits as visit
      where visit.id = visit_record.id
        and visit.contact_id = contact_record.id
        and visit.status = 'attended'::public.visit_status
      for share;

      if not found
        or contact_record.assignee_kind <> 'user'::public.assignee_kind
        or contact_record.assignee_user_id is null
        or contact_record.opt_out
        or contact_record.automations_paused
        or exists (
          select 1
          from public.pipeline_stages as stage
          where stage.id = contact_record.stage_id
            and stage.system_kind in (
              'won'::public.stage_system_kind,
              'lost'::public.stage_system_kind
            )
        )
      then
        continue;
      end if;

      due_date :=
        (visit_record.starts_at at time zone store_timezone)::date
        + m7_days_after;
      due_at := (due_date::timestamp + m7_at) at time zone store_timezone;

      insert into public.tasks (
        title,
        type,
        contact_id,
        assignee_id,
        due_at,
        priority,
        suggested_message,
        origin,
        visit_id,
        dedupe_key
      )
      values (
        'Retornar para quem visitou ontem',
        'whatsapp'::public.task_type,
        contact_record.id,
        contact_record.assignee_user_id,
        due_at,
        'normal'::public.task_priority,
        m7_record.template,
        'post_visit'::public.task_origin,
        visit_record.id,
        'post_visit:' || visit_record.id::text
      )
      on conflict (dedupe_key) do nothing;

      get diagnostics affected_rows = row_count;
      result_post_visit := result_post_visit + affected_rows;
    end loop;
  end if;

  select message.*
  into m9_record
  from public.automation_messages as message
  where message.code = 'M9'::public.automation_code;

  if coalesce(m9_record.enabled, false)
    and pg_catalog.jsonb_typeof(m9_record.timing -> 'days') = 'array'
  then
    select pg_catalog.array_agg(
      (element.value #>> '{}')::integer
      order by element.ordinality
    )
    into m9_days
    from pg_catalog.jsonb_array_elements(m9_record.timing -> 'days')
      with ordinality as element(value, ordinality);

    for target_contact_id in
      select contact.id
      from public.contacts as contact
      join public.pipeline_stages as stage
        on stage.id = contact.stage_id
      where stage.system_kind in (
          'negotiating'::public.stage_system_kind,
          'attended'::public.stage_system_kind
        )
        and contact.is_demo = false
        and contact.assignee_kind = 'user'::public.assignee_kind
        and contact.assignee_user_id is not null
        and not contact.opt_out
        and not contact.automations_paused
        and contact.last_outbound_at is not null
        and (
          contact.last_inbound_at is null
          or contact.last_inbound_at < contact.last_outbound_at
        )
        and not exists (
          select 1
          from public.visits as visit
          where visit.contact_id = contact.id
            and visit.status = 'scheduled'::public.visit_status
        )
        and not exists (
          select 1
          from public.cadence_runs as run
          where run.contact_id = contact.id
            and run.status = 'active'::public.cadence_run_status
        )
        and p_now >= contact.last_outbound_at
          + (m9_days[1] * interval '1 day')
        and p_now < contact.last_outbound_at
          + (
            m9_days[pg_catalog.cardinality(m9_days)]
            * interval '1 day'
          )
      order by contact.id
    loop
      select contact.*
      into contact_record
      from public.contacts as contact
      where contact.id = target_contact_id
        and contact.is_demo = false
      for update skip locked;

      if not found then
        continue;
      end if;

      if contact_record.assignee_kind <> 'user'::public.assignee_kind
        or contact_record.assignee_user_id is null
        or contact_record.opt_out
        or contact_record.automations_paused
        or contact_record.last_outbound_at is null
        or (
          contact_record.last_inbound_at is not null
          and contact_record.last_inbound_at >= contact_record.last_outbound_at
        )
        or exists (
          select 1
          from public.visits as visit
          where visit.contact_id = contact_record.id
            and visit.status = 'scheduled'::public.visit_status
        )
        or exists (
          select 1
          from public.cadence_runs as run
          where run.contact_id = contact_record.id
            and run.status = 'active'::public.cadence_run_status
        )
      then
        continue;
      end if;

      select stage.system_kind
      into stage_kind
      from public.pipeline_stages as stage
      where stage.id = contact_record.stage_id;

      if stage_kind is null or stage_kind not in (
        'negotiating'::public.stage_system_kind,
        'attended'::public.stage_system_kind
      )
        or p_now < contact_record.last_outbound_at
          + (m9_days[1] * interval '1 day')
        or p_now >= contact_record.last_outbound_at
          + (
            m9_days[pg_catalog.cardinality(m9_days)]
            * interval '1 day'
          )
      then
        continue;
      end if;

      insert into public.cadence_runs (
        contact_id,
        anchor_at,
        total_steps
      )
      values (
        contact_record.id,
        contact_record.last_outbound_at,
        pg_catalog.cardinality(m9_days)::smallint
      )
      on conflict do nothing;

      get diagnostics affected_rows = row_count;
      if affected_rows > 0 then
        result_runs_started := result_runs_started + 1;
        insert into public.activities (
          contact_id,
          type,
          payload,
          actor_kind,
          actor_id
        )
        values (
          contact_record.id,
          'cadence_started'::public.activity_type,
          pg_catalog.jsonb_build_object(
            'anchor_at', contact_record.last_outbound_at,
            'total_steps', pg_catalog.cardinality(m9_days)
          ),
          'system'::public.actor_kind,
          null
        );
      end if;
    end loop;
  end if;

  for target_contact_id in
    select distinct run.contact_id
    from public.cadence_runs as run
    join public.contacts as contact
      on contact.id = run.contact_id
    where contact.is_demo = false
      and run.status = 'active'::public.cadence_run_status
    order by run.contact_id
  loop
    select contact.*
    into contact_record
    from public.contacts as contact
    where contact.id = target_contact_id
      and contact.is_demo = false
    for update skip locked;

    if not found then
      continue;
    end if;

    select run.*
    into run_record
    from public.cadence_runs as run
    where run.contact_id = target_contact_id
      and run.status = 'active'::public.cadence_run_status
    for update;

    if not found then
      continue;
    end if;

    select stage.system_kind
    into stage_kind
    from public.pipeline_stages as stage
    where stage.id = contact_record.stage_id;

    if stage_kind = 'lost'::public.stage_system_kind then
      update public.cadence_runs
      set status = 'completed'::public.cadence_run_status
      where id = run_record.id
        and status = 'active'::public.cadence_run_status;

      update public.tasks
      set status = 'cancelled'::public.task_status
      where cadence_run_id = run_record.id
        and origin = 'cadence'::public.task_origin
        and status = 'open'::public.task_status;
      continue;
    end if;

    select exists (
      select 1
      from public.visits as visit
      where visit.contact_id = contact_record.id
        and visit.status = 'scheduled'::public.visit_status
    )
    into scheduled_visit;

    if contact_record.opt_out
      or contact_record.automations_paused
      or not coalesce(m9_record.enabled, false)
      or stage_kind = 'won'::public.stage_system_kind
      or stage_kind is null
      or stage_kind not in (
        'negotiating'::public.stage_system_kind,
        'attended'::public.stage_system_kind
      )
      or scheduled_visit
      or contact_record.assignee_kind <> 'user'::public.assignee_kind
      or contact_record.assignee_user_id is null
    then
      update public.cadence_runs
      set status = 'stopped'::public.cadence_run_status,
        stop_reason = case
          when contact_record.opt_out then 'opt_out'
          when contact_record.automations_paused then 'paused'
          else 'ineligible'
        end
      where id = run_record.id;

      update public.tasks
      set status = 'cancelled'::public.task_status
      where cadence_run_id = run_record.id
        and origin = 'cadence'::public.task_origin
        and status = 'open'::public.task_status;

      insert into public.activities (
        contact_id,
        type,
        payload,
        actor_kind,
        actor_id
      )
      values (
        contact_record.id,
        'cadence_stopped'::public.activity_type,
        pg_catalog.jsonb_build_object(
          'reason',
          case
            when contact_record.opt_out then 'opt_out'
            when contact_record.automations_paused then 'paused'
            else 'ineligible'
          end
        ),
        'system'::public.actor_kind,
        null
      );
      result_runs_stopped := result_runs_stopped + 1;
      continue;
    end if;

    if m9_days is null then
      select pg_catalog.array_agg(
        (element.value #>> '{}')::integer
        order by element.ordinality
      )
      into m9_days
      from pg_catalog.jsonb_array_elements(m9_record.timing -> 'days')
        with ordinality as element(value, ordinality);
    end if;

    current_step := 0;
    for affected_rows in 1..least(
      run_record.total_steps::integer,
      pg_catalog.cardinality(m9_days)
    )
    loop
      if p_now >= run_record.anchor_at
        + (m9_days[affected_rows] * interval '1 day')
      then
        current_step := affected_rows;
      end if;
    end loop;

    if current_step > run_record.last_step then
      if run_record.last_step > 0 then
        update public.tasks
        set status = 'cancelled'::public.task_status
        where cadence_run_id = run_record.id
          and origin = 'cadence'::public.task_origin
          and status = 'open'::public.task_status;
      end if;

      insert into public.tasks (
        title,
        type,
        contact_id,
        assignee_id,
        due_at,
        priority,
        suggested_message,
        origin,
        cadence_run_id,
        dedupe_key
      )
      values (
        case
          when current_step = run_record.total_steps
            then pg_catalog.format(
              'Follow-up %s de %s sem resposta',
              current_step,
              run_record.total_steps
            )
          else pg_catalog.format(
            'Follow-up %s de %s',
            current_step,
            run_record.total_steps
          )
        end,
        'whatsapp'::public.task_type,
        contact_record.id,
        contact_record.assignee_user_id,
        run_record.anchor_at + (m9_days[current_step] * interval '1 day'),
        case
          when current_step = run_record.total_steps
            then 'high'::public.task_priority
          else 'normal'::public.task_priority
        end,
        m9_record.template,
        'cadence'::public.task_origin,
        run_record.id,
        pg_catalog.format('cadence:%s:%s', run_record.id, current_step)
      )
      on conflict (dedupe_key) do nothing
      returning id into created_task_id;

      get diagnostics affected_rows = row_count;
      if affected_rows > 0 and m9_record.ai_written then
        perform public.enqueue_job(
          'ai.follow_up_draft',
          pg_catalog.jsonb_build_object('taskId', created_task_id),
          pg_catalog.now(),
          pg_catalog.format('ai.follow_up_draft:%s', created_task_id)
        );
      end if;
      result_steps_created := result_steps_created + affected_rows;

      update public.cadence_runs
      set last_step = current_step,
          last_step_at = p_now
      where id = run_record.id;
      run_record.last_step := current_step::smallint;
      run_record.last_step_at := p_now;
    end if;

    lost_due_at := greatest(
      run_record.anchor_at
        + (m9_days[run_record.total_steps] * interval '1 day'),
      run_record.last_step_at
    ) + (
      coalesce(
        (
          select settings.auto_lost_days
          from public.app_settings as settings
          where settings.id = 1
        ),
        7
      ) * interval '1 day'
    );

    if run_record.last_step = run_record.total_steps
      and current_step = run_record.total_steps
      and p_now >= lost_due_at
    then
      select reason.id, reason.active
      into lost_reason_id, lost_reason_active
      from public.lost_reasons as reason
      where reason.system_kind = 'stopped_responding';

      if lost_reason_id is null or not coalesce(lost_reason_active, false) then
        update public.cadence_runs
        set status = 'stopped'::public.cadence_run_status,
            stop_reason = 'no_lost_reason'
        where id = run_record.id;

        update public.tasks
        set status = 'cancelled'::public.task_status
        where cadence_run_id = run_record.id
          and origin = 'cadence'::public.task_origin
          and status = 'open'::public.task_status;

        insert into public.activities (
          contact_id,
          type,
          payload,
          actor_kind,
          actor_id
        )
        values (
          contact_record.id,
          'cadence_stopped'::public.activity_type,
          pg_catalog.jsonb_build_object('reason', 'no_lost_reason'),
          'system'::public.actor_kind,
          null
        );
        result_runs_stopped := result_runs_stopped + 1;
      else
        perform public.apply_mark_lost(
          contact_record.id,
          lost_reason_id,
          'Sem resposta após o último follow-up',
          null,
          null,
          null,
          false,
          null,
          'system'::public.actor_kind,
          null
        );

        update public.cadence_runs
        set status = 'lost'::public.cadence_run_status,
            lost_at = p_now
        where id = run_record.id;

        insert into public.activities (
          contact_id,
          type,
          payload,
          actor_kind,
          actor_id
        )
        values (
          contact_record.id,
          'auto_lost'::public.activity_type,
          pg_catalog.jsonb_build_object(
            'reason_id', lost_reason_id,
            'lost_at', p_now,
            'due_at', lost_due_at
          ),
          'system'::public.actor_kind,
          null
        );
        result_lost := result_lost + 1;
      end if;
    end if;
  end loop;

  return pg_catalog.jsonb_build_object(
    'post_visit_created', result_post_visit,
    'runs_started', result_runs_started,
    'steps_created', result_steps_created,
    'runs_stopped', result_runs_stopped,
    'lost', result_lost
  );
end;
$$;
