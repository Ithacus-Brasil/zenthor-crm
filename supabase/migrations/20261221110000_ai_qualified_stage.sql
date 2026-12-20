create or replace function private.move_contact_to_qualified(
  p_contact_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_stage_id uuid;
  contact_stage_phase public.pipeline_phase;
  contact_stage_position integer;
  qualified_stage_id uuid;
  qualified_stage_position integer;
begin
  select stage.id, stage.position
  into qualified_stage_id, qualified_stage_position
  from public.pipeline_stages as stage
  where stage.system_kind = 'qualified'::public.stage_system_kind
    and stage.active
  order by stage.position, stage.id
  limit 1;

  if not found then
    return false;
  end if;

  select contact.stage_id
  into contact_stage_id
  from public.contacts as contact
  where contact.id = p_contact_id
  for update;

  if not found then
    return false;
  end if;

  if contact_stage_id is not null then
    select stage.phase, stage.position
    into contact_stage_phase, contact_stage_position
    from public.pipeline_stages as stage
    where stage.id = contact_stage_id;

    if not found
      or contact_stage_phase <> 'presales'::public.pipeline_phase
      or contact_stage_position >= qualified_stage_position
    then
      return false;
    end if;
  end if;

  perform pg_catalog.set_config('app.actor_kind', 'ai', true);

  update public.contacts as contact
  set stage_id = qualified_stage_id
  where contact.id = p_contact_id
    and contact.stage_id is distinct from qualified_stage_id;

  return found;
end;
$$;

revoke all on function private.move_contact_to_qualified(uuid)
from public, anon, authenticated;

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
  sales_stage_id uuid;
  selected_seller_id uuid;
  selected_seller_name text;
  seller_full_name text;
  reason_label text;
  notification_body text;
  notification_title text;
  selected_workshop_user_id uuid;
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
    'workshop'
  ) then
    raise exception using
      errcode = '22023',
      message = 'invalid_reason';
  end if;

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
    select stage.id
    into sales_stage_id
    from public.pipeline_stages as stage
    where stage.phase = 'sales'::public.pipeline_phase
      and stage.active
      and stage.system_kind is distinct from 'won'::public.stage_system_kind
      and stage.system_kind is distinct from 'lost'::public.stage_system_kind
    order by stage.position, stage.id
    limit 1;

    if sales_stage_id is null then
      raise exception using
        errcode = '22023',
        message = 'sales_stage_missing';
    end if;
  end if;

  update public.contacts as contact
  set qualification_incomplete = not p_qualification_complete,
      handoff_at = pg_catalog.now(),
      handoff_reason = p_reason,
      handoff_question = case
        when p_reason = 'cannot_answer' then p_question
        else null
      end,
      handoff_alert_at = case
        when selected_seller_id is null then null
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
        else coalesce(sales_stage_id, contact.stage_id)
      end
  where contact.id = contact_record.id;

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

revoke all on function public.handoff_contact(
  uuid,
  text,
  boolean,
  text,
  timestamptz,
  timestamptz
)
from public, anon, authenticated;
grant execute on function public.handoff_contact(
  uuid,
  text,
  boolean,
  text,
  timestamptz,
  timestamptz
)
to service_role;

create or replace function public.ai_mark_qualified(p_conversation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_record public.conversations%rowtype;
  contact_record public.contacts%rowtype;
begin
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

  if contact_record.anonymized_at is not null or contact_record.is_demo then
    return false;
  end if;

  return private.move_contact_to_qualified(contact_record.id);
end;
$$;

revoke all on function public.ai_mark_qualified(uuid)
from public, anon, authenticated;
grant execute on function public.ai_mark_qualified(uuid)
to service_role;
