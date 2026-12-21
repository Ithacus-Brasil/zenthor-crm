do $$
declare
  ai_handling_position integer;
begin
  if exists (
    select 1
    from public.pipeline_stages as stage
    where stage.system_kind = 'disqualified'::public.stage_system_kind
  ) then
    return;
  end if;

  select stage.position
  into ai_handling_position
  from public.pipeline_stages as stage
  where stage.system_kind = 'ai_handling'::public.stage_system_kind
    and stage.phase = 'presales'::public.pipeline_phase;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'ai_handling_stage_missing';
  end if;

  update public.pipeline_stages as stage
  set position = stage.position + 1
  where stage.phase = 'presales'::public.pipeline_phase
    and stage.position > ai_handling_position;

  insert into public.pipeline_stages (
    name,
    phase,
    position,
    system_kind,
    active
  )
  values (
    'Desqualificado',
    'presales'::public.pipeline_phase,
    ai_handling_position + 1,
    'disqualified'::public.stage_system_kind,
    true
  )
  on conflict (system_kind) do nothing;
end;
$$;

create or replace function public.prevent_disqualified_visit_stage()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.pipeline_stages as old_stage
    join public.pipeline_stages as new_stage
      on new_stage.id = new.stage_id
    where old_stage.id = old.stage_id
      and old_stage.system_kind = 'disqualified'::public.stage_system_kind
      and new_stage.system_kind = 'visit_scheduled'::public.stage_system_kind
  ) then
    raise exception using
      errcode = '22023',
      message = 'Disqualified contacts cannot schedule visits';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_disqualified_visit_stage()
from public, anon, authenticated;

create trigger contacts_prevent_disqualified_visit_stage
before update of stage_id on public.contacts
for each row
execute function public.prevent_disqualified_visit_stage();

alter table public.contacts
  drop constraint contacts_handoff_reason_valid;

alter table public.contacts
  add constraint contacts_handoff_reason_valid
  check (
    handoff_reason is null
    or handoff_reason in (
      'price_question',
      'human_request',
      'negotiation',
      'financing',
      'wrong_number',
      'spam',
      'no_interest',
      'just_curious',
      'resale',
      'cannot_answer',
      'other_city',
      'qualified',
      'visit_scheduled',
      'other',
      'workshop'
    )
  );

create or replace function public.handoff_contact(
  p_conversation_id uuid,
  p_reason text,
  p_qualification_complete boolean,
  p_question text,
  p_notify_at timestamptz,
  p_alert_at timestamptz
)
returns table (
  seller_id uuid,
  seller_name text,
  already_handed_off boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_record public.conversations%rowtype;
  contact_record public.contacts%rowtype;
  contact_stage_phase public.pipeline_phase;
  target_stage_id uuid;
  selected_seller_id uuid;
  selected_seller_name text;
  seller_full_name text;
  reason_label text;
  notification_body text;
  notification_title text;
  selected_workshop_user_id uuid;
  is_disqualified boolean;
  handoff_at_value timestamptz;
begin
  perform pg_catalog.set_config('app.actor_kind', 'ai', true);

  if p_reason is null or p_reason not in (
    'price_question',
    'human_request',
    'negotiation',
    'financing',
    'resale',
    'cannot_answer',
    'other_city',
    'qualified',
    'visit_scheduled',
    'other',
    'workshop',
    'wrong_number',
    'spam',
    'no_interest',
    'just_curious'
  ) then
    raise exception using
      errcode = '22023',
      message = 'invalid_reason';
  end if;

  is_disqualified := p_reason in (
    'financing',
    'wrong_number',
    'spam',
    'no_interest',
    'just_curious'
  );
  handoff_at_value := pg_catalog.now();

  if p_question is not null
    and (
      p_reason <> 'cannot_answer'
      or pg_catalog.char_length(p_question) > 500
    )
  then
    raise exception using
      errcode = '22023',
      message = 'invalid_question';
  end if;

  select conversation.*
  into conversation_record
  from public.conversations as conversation
  where conversation.id = p_conversation_id
  for update;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'conversation_not_found';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = conversation_record.contact_id
  for update;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'contact_not_found';
  end if;

  if contact_record.handoff_at is not null
    and (
      contact_record.assignee_kind = 'user'::public.assignee_kind
      or conversation_record.ai_paused
    )
  then
    select profile.full_name
    into seller_full_name
    from public.profiles as profile
    where profile.id = contact_record.assignee_user_id;

    selected_seller_name := coalesce(
      nullif(
        pg_catalog.split_part(
          pg_catalog.regexp_replace(
            pg_catalog.btrim(seller_full_name),
            '[[:space:]]+',
            ' ',
            'g'
          ),
          ' ',
          1
        ),
        ''
      ),
      'um vendedor'
    );

    return query
    select contact_record.assignee_user_id, selected_seller_name, true;
    return;
  end if;

  if p_reason = 'workshop' then
    select profile.id
    into selected_workshop_user_id
    from public.ai_settings as settings
    join public.profiles as profile
      on profile.id = settings.workshop_user_id
      and profile.active
    where settings.id = 1;

    update public.contacts as contact
    set handoff_reason = 'workshop',
        handoff_question = null,
        handoff_at = pg_catalog.now(),
        handoff_alert_at = null
    where contact.id = contact_record.id;

    update public.conversations as conversation
    set ai_paused = true,
        inbox = 'other'::public.inbox_kind
    where conversation.id = conversation_record.id;

    insert into public.messages (
      conversation_id,
      channel_id,
      direction,
      sender_kind,
      type,
      body,
      status
    )
    values (
      conversation_record.id,
      conversation_record.channel_id,
      'out'::public.message_direction,
      'system'::public.sender_kind,
      'text'::public.message_type,
      'A IA passou a conversa para a oficina.',
      'sent'::public.message_status
    );

    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id
    )
    values (
      contact_record.id,
      'ai_handoff'::public.activity_type,
      pg_catalog.jsonb_build_object(
        'conversation_id', conversation_record.id,
        'reason', 'workshop',
        'qualification_complete', p_qualification_complete,
        'workshop_user_id', selected_workshop_user_id
      ),
      'ai'::public.actor_kind,
      null
    );

    notification_title := 'Oficina: ' || coalesce(
      nullif(pg_catalog.btrim(contact_record.name), ''),
      contact_record.phone_e164,
      'contato'
    );

    if selected_workshop_user_id is not null then
      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link,
        contact_id,
        available_at
      )
      values (
        selected_workshop_user_id,
        'workshop'::public.notification_type,
        notification_title,
        'Atendimento de oficina solicitado.',
        '/conversas?c=' || conversation_record.id::text,
        contact_record.id,
        coalesce(p_notify_at, pg_catalog.now())
      );
    else
      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link,
        contact_id,
        available_at
      )
      select
        profile.id,
        'handoff_unassigned'::public.notification_type,
        'Lead da IA sem responsável pela oficina: ' || coalesce(
          nullif(pg_catalog.btrim(contact_record.name), ''),
          contact_record.phone_e164,
          'contato'
        ),
        'A oficina não tem responsável ativo configurado.',
        '/conversas?c=' || conversation_record.id::text,
        contact_record.id,
        coalesce(p_notify_at, pg_catalog.now())
      from public.profiles as profile
      where profile.active
        and exists (
          select 1
          from public.role_permissions as permission
          where permission.role_key = profile.role_key
            and permission.permission_key = 'contacts.reassign'
        );
    end if;

    return query
    select selected_workshop_user_id, null::text, false;
    return;
  end if;

  select visit.seller_id
  into selected_seller_id
  from public.visits as visit
  where visit.contact_id = contact_record.id
    and visit.status = 'scheduled'::public.visit_status
    and visit.created_by_kind = 'ai'::public.visit_created_by_kind
  limit 1;

  if selected_seller_id is null
    and contact_record.assignee_kind = 'user'::public.assignee_kind
    and exists (
      select 1
      from public.profiles as profile
      where profile.id = contact_record.assignee_user_id
        and profile.active
    )
  then
    selected_seller_id := contact_record.assignee_user_id;
  end if;

  if selected_seller_id is null then
    selected_seller_id := public.pick_round_robin_seller();
  end if;

  if selected_seller_id is not null then
    select profile.full_name
    into seller_full_name
    from public.profiles as profile
    where profile.id = selected_seller_id;

    selected_seller_name := coalesce(
      nullif(
        pg_catalog.split_part(
          pg_catalog.regexp_replace(
            pg_catalog.btrim(seller_full_name),
            '[[:space:]]+',
            ' ',
            'g'
          ),
          ' ',
          1
        ),
        ''
      ),
      'um vendedor'
    );
  else
    selected_seller_name := 'um vendedor';
  end if;

  select stage.phase
  into contact_stage_phase
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if (
      p_reason <> 'qualified'
      or p_qualification_complete is distinct from true
    )
    and (
      contact_record.stage_id is null
      or contact_stage_phase = 'presales'::public.pipeline_phase
    )
  then
    if is_disqualified then
      select stage.id
      into target_stage_id
      from public.pipeline_stages as stage
      where stage.system_kind = 'disqualified'::public.stage_system_kind
        and stage.phase = 'presales'::public.pipeline_phase
        and stage.active
      order by stage.position, stage.id
      limit 1;
    end if;

    if target_stage_id is null then
      select stage.id
      into target_stage_id
      from public.pipeline_stages as stage
      where stage.phase = 'sales'::public.pipeline_phase
        and stage.active
        and stage.system_kind is distinct from 'won'::public.stage_system_kind
        and stage.system_kind is distinct from 'lost'::public.stage_system_kind
      order by stage.position, stage.id
      limit 1;

      if target_stage_id is null then
        raise exception using
          errcode = '22023',
          message = 'sales_stage_missing';
      end if;
    end if;
  end if;

  update public.contacts as contact
  set qualification_incomplete = not p_qualification_complete,
      handoff_at = handoff_at_value,
      handoff_reason = p_reason,
      handoff_question = case
        when p_reason = 'cannot_answer' then p_question
        else null
      end,
      handoff_alert_at = case
        when selected_seller_id is null or is_disqualified then null
        else p_alert_at
      end,
      assignee_kind = case
        when selected_seller_id is null then 'none'::public.assignee_kind
        else 'user'::public.assignee_kind
      end,
      assignee_user_id = selected_seller_id,
      stage_id = case
        when p_reason = 'qualified'
          and p_qualification_complete is true then contact.stage_id
        else coalesce(target_stage_id, contact.stage_id)
      end
  where contact.id = contact_record.id;

  if selected_seller_id is not null and is_disqualified then
    insert into public.tasks (
      title,
      type,
      contact_id,
      assignee_id,
      due_at,
      priority,
      origin,
      dedupe_key
    )
    values (
      'Revisar contato desqualificado',
      'other'::public.task_type,
      contact_record.id,
      selected_seller_id,
      handoff_at_value,
      'normal'::public.task_priority,
      'manual'::public.task_origin,
      pg_catalog.format(
        'disqualified-review:%s:%s',
        contact_record.id,
        pg_catalog.floor(pg_catalog.date_part('epoch', handoff_at_value))::bigint
      )
    )
    on conflict (dedupe_key) do nothing;
  end if;

  if p_reason = 'qualified' and p_qualification_complete is true then
    perform private.move_contact_to_qualified(contact_record.id);
  end if;

  update public.conversations as conversation
  set ai_paused = true
  where conversation.id = conversation_record.id;

  insert into public.messages (
    conversation_id,
    channel_id,
    direction,
    sender_kind,
    type,
    body,
    status
  )
  values (
    conversation_record.id,
    conversation_record.channel_id,
    'out'::public.message_direction,
    'system'::public.sender_kind,
    'text'::public.message_type,
    case
      when selected_seller_id is null
        then 'A IA passou a conversa. Nenhum vendedor no rodízio.'
      else 'A IA passou a conversa para ' || selected_seller_name || '.'
    end,
    'sent'::public.message_status
  );

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    contact_record.id,
    'ai_handoff'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'conversation_id', conversation_record.id,
      'reason', p_reason,
      'qualification_complete', p_qualification_complete,
      'seller_id', selected_seller_id
    ),
    'ai'::public.actor_kind,
    null
  );

  reason_label := case p_reason
    when 'qualified' then 'Qualificação completa'
    when 'human_request' then 'Pediu para falar com um vendedor'
    when 'visit_scheduled' then 'Visita agendada'
    when 'negotiation' then 'Quer negociar condições'
    when 'financing' then 'Insiste em financiamento'
    when 'wrong_number' then 'Número errado'
    when 'spam' then 'Spam'
    when 'no_interest' then 'Sem interesse'
    when 'just_curious' then 'Só curiosidade'
    when 'resale' then 'Revenda, atacado ou aluguel'
    when 'cannot_answer' then 'A IA não soube responder'
    when 'price_question' then 'Perguntou o preço'
    when 'other_city' then 'Mora em outra cidade'
    else 'Outro motivo'
  end;
  notification_body := reason_label || case
    when p_qualification_complete then ''
    else ' · qualificação incompleta'
  end;

  if selected_seller_id is not null then
    notification_title := 'Novo lead da IA: ' || coalesce(
      nullif(pg_catalog.btrim(contact_record.name), ''),
      contact_record.phone_e164,
      'contato'
    );

    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link,
      contact_id,
      available_at
    )
    values (
      selected_seller_id,
      'handoff'::public.notification_type,
      notification_title,
      notification_body,
      '/conversas?c=' || conversation_record.id::text,
      contact_record.id,
      coalesce(p_notify_at, pg_catalog.now())
    );
  else
    notification_title := 'Lead da IA sem vendedor: ' || coalesce(
      nullif(pg_catalog.btrim(contact_record.name), ''),
      contact_record.phone_e164,
      'contato'
    );

    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link,
      contact_id,
      available_at
    )
    select
      profile.id,
      'handoff_unassigned'::public.notification_type,
      notification_title,
      notification_body,
      '/conversas?c=' || conversation_record.id::text,
      contact_record.id,
      coalesce(p_notify_at, pg_catalog.now())
    from public.profiles as profile
    where profile.active
      and exists (
        select 1
        from public.role_permissions as permission
        where permission.role_key = profile.role_key
          and permission.permission_key = 'contacts.reassign'
      );
  end if;

  return query
  select selected_seller_id, selected_seller_name, false;
end;
$$;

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
        and not exists (
          select 1
          from public.pipeline_stages as stage
          where stage.id = contact.stage_id
            and stage.system_kind = 'disqualified'::public.stage_system_kind
        )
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
              'lost'::public.stage_system_kind,
              'disqualified'::public.stage_system_kind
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
        and (
          contact.imported_at is null
          or contact.last_outbound_at > contact.imported_at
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
        or contact_record.last_outbound_at <= contact_record.imported_at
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

create or replace function public.process_handoff_alerts(p_now timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  conversation_id uuid;
  alert_minutes integer;
  processed_count integer := 0;
  notification_title text;
begin
  select settings.handoff_alert_minutes
  into alert_minutes
  from public.ai_settings as settings
  where settings.id = 1;

  for contact_record in
    select contact.*
    from public.contacts as contact
    where contact.handoff_alert_at <= p_now
    order by contact.handoff_alert_at, contact.id
    for update skip locked
  loop
    update public.contacts
    set handoff_alert_at = null
    where id = contact_record.id;

    processed_count := processed_count + 1;

    if contact_record.handoff_at is not null
      and not exists (
        select 1
        from public.pipeline_stages as stage
        where stage.id = contact_record.stage_id
          and stage.system_kind = 'disqualified'::public.stage_system_kind
      )
      and not exists (
        select 1
        from public.conversations as conversation
        join public.messages as message
          on message.conversation_id = conversation.id
        where conversation.contact_id = contact_record.id
          and message.sender_kind = 'user'::public.sender_kind
          and message.created_at > contact_record.handoff_at
      )
    then
      select conversation.id
      into conversation_id
      from public.conversations as conversation
      where conversation.contact_id = contact_record.id
      order by conversation.last_message_at desc nulls last, conversation.id
      limit 1;

      notification_title := 'Sem resposta: ' || coalesce(
        nullif(pg_catalog.btrim(contact_record.name), ''),
        contact_record.phone_e164,
        'contato'
      );

      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link,
        contact_id,
        available_at
      )
      select
        recipient.user_id,
        'handoff_no_reply'::public.notification_type,
        notification_title,
        'Lead da IA sem resposta há ' || alert_minutes::text || ' min',
        case
          when conversation_id is null then null
          else '/conversas?c=' || conversation_id::text
        end,
        contact_record.id,
        p_now
      from (
        select contact_record.assignee_user_id as user_id
        where contact_record.assignee_user_id is not null
        union
        select profile.id
        from public.profiles as profile
        where profile.active
          and profile.role_key in ('manager', 'admin')
      ) as recipient
      join public.profiles as profile
        on profile.id = recipient.user_id
        and profile.active;
    end if;
  end loop;

  return processed_count;
end;
$$;

create or replace function public.mark_visit_no_show(p_visit_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  visit_record public.visits%rowtype;
  contact_record public.contacts%rowtype;
  visit_contact_id uuid;
  store_timezone text;
  negotiating_stage_id uuid;
  contact_stage_kind public.stage_system_kind;
  task_id uuid;
  contact_label text;
begin
  select visit.contact_id
  into visit_contact_id
  from public.visits as visit
  where visit.id = p_visit_id;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = visit_contact_id
  for update;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  select visit.*
  into visit_record
  from public.visits as visit
  where visit.id = p_visit_id
  for update;

  if not found
    or visit_record.contact_id is distinct from visit_contact_id
    or not coalesce(public.can_see_contact(visit_record.contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  if visit_record.status <> 'scheduled'::public.visit_status then
    raise exception using
      errcode = '22023',
      message = 'Visit is not scheduled';
  end if;

  select settings.timezone
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;

  if (visit_record.starts_at at time zone store_timezone)::date
    > (pg_catalog.now() at time zone store_timezone)::date
  then
    raise exception using
      errcode = '22023',
      message = 'Visit has not happened yet';
  end if;

  if pg_catalog.now() < visit_record.starts_at then
    raise exception using
      errcode = '22023',
      message = 'Visit has not started yet';
  end if;

  contact_label := nullif(pg_catalog.btrim(contact_record.name), '');

  if contact_label is null and contact_record.phone_e164 is not null then
    if contact_record.phone_e164 ~ '^\+55[0-9]{10,11}$' then
      contact_label :=
        '(' || pg_catalog.substr(contact_record.phone_e164, 4, 2)
        || ') '
        || pg_catalog.substr(
          contact_record.phone_e164
          , 6,
          pg_catalog.char_length(contact_record.phone_e164) - 9
        )
        || '-'
        || pg_catalog.right(contact_record.phone_e164, 4);
    else
      contact_label := contact_record.phone_e164;
    end if;
  end if;

  contact_label := coalesce(contact_label, 'contato');

  update public.visits
  set status = 'no_show'::public.visit_status
  where id = p_visit_id;

  update public.scheduled_messages
  set status = 'cancelled'::public.scheduled_message_status,
      skip_reason = 'visit_closed'
  where visit_id = p_visit_id
    and status = 'scheduled'::public.scheduled_message_status;

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_stage_kind is distinct from 'disqualified'::public.stage_system_kind then
    insert into public.tasks (
      title,
      type,
      contact_id,
      assignee_id,
      due_at,
      priority,
      origin,
      visit_id,
      dedupe_key
    )
    values (
      'Reagendar visita de ' || contact_label,
      'whatsapp'::public.task_type,
      visit_record.contact_id,
      case
        when contact_record.assignee_kind = 'user'
          and contact_record.assignee_user_id is not null
          then contact_record.assignee_user_id
        else visit_record.seller_id
      end,
      pg_catalog.now(),
      'high'::public.task_priority,
      'no_show'::public.task_origin,
      p_visit_id,
      'no_show:' || p_visit_id::text
    )
    returning id into task_id;
  end if;

  if contact_stage_kind = 'visit_scheduled'::public.stage_system_kind then
    select stage.id
    into negotiating_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'negotiating'::public.stage_system_kind
      and stage.active;

    if negotiating_stage_id is null then
      raise exception using
        errcode = '22023',
        message = 'Negotiating stage must be active';
    end if;

    perform public.move_contact_stage(
      visit_record.contact_id,
      negotiating_stage_id
    );
  end if;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    visit_record.contact_id,
    'visit_no_show'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'visit_id', p_visit_id,
      'task_id', task_id
    ),
    'user'::public.actor_kind,
    auth.uid()
  );

  return task_id;
end;
$$;

create or replace function public.move_contact_stage(
  p_contact_id uuid,
  p_stage_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  old_stage_kind public.stage_system_kind;
  target_stage_kind public.stage_system_kind;
begin
  if not coalesce(public.can_see_contact(p_contact_id), false) then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  perform pg_catalog.set_config('app.pipeline_rpc', 'on', true);

  begin
    select contact.*
    into contact_record
    from public.contacts as contact
    where contact.id = p_contact_id
    for update;

    if not found then
      raise exception using
        errcode = '42501',
        message = 'Contact is not visible';
    end if;

    if not coalesce(public.can_see_contact(p_contact_id), false) then
      raise exception using
        errcode = '42501',
        message = 'Contact is not visible';
    end if;

    if p_stage_id is not null then
      select stage.system_kind
      into target_stage_kind
      from public.pipeline_stages as stage
      where stage.id = p_stage_id
        and stage.active;

      if not found then
        raise exception using
          errcode = '22023',
          message = 'Target stage must be active';
      end if;
    end if;

    if target_stage_kind = 'disqualified'::public.stage_system_kind then
      update public.conversations
      set ai_paused = true
      where contact_id = p_contact_id
        and not ai_paused;
    end if;

    if contact_record.stage_id is not distinct from p_stage_id then
      perform pg_catalog.set_config('app.pipeline_rpc', '', true);
      return;
    end if;

    if target_stage_kind in ('won', 'lost') then
      raise exception using
        errcode = '22023',
        message = 'Use mark_won or mark_lost for terminal stages';
    end if;

    select stage.system_kind
    into old_stage_kind
    from public.pipeline_stages as stage
    where stage.id = contact_record.stage_id;

    if old_stage_kind = 'won' then
      raise exception using
        errcode = '42501',
        message = 'Sale must be reverted first';
    end if;

    if old_stage_kind = 'lost' then
      update public.contacts
      set stage_id = p_stage_id,
          lost_reason_id = null,
          lost_comment = null,
          lost_at = null,
          lost_variant_id = null,
          lost_expected_price = null,
          lost_where = null,
          lost_back_in_stock_alert = false,
          recovery_date = null
      where id = p_contact_id;
    else
      update public.contacts
      set stage_id = p_stage_id
      where id = p_contact_id;
    end if;
  exception
    when others then
      perform pg_catalog.set_config('app.pipeline_rpc', '', true);
      raise;
  end;

  perform pg_catalog.set_config('app.pipeline_rpc', '', true);
end;
$$;
