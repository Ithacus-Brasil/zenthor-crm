create table public.stage_move_rules (
  rule_key text primary key
    constraint stage_move_rules_rule_key_valid
    check (
      rule_key in (
        'new_contact',
        'ai_start',
        'ai_handoff',
        'visit_scheduled',
        'visit_attended',
        'visit_cancelled'
      )
    ),
  stage_id uuid references public.pipeline_stages(id) on delete set null,
  updated_at timestamptz not null default pg_catalog.now(),
  updated_by uuid references auth.users(id) default auth.uid()
);

insert into public.stage_move_rules (rule_key, stage_id)
values
  ('new_contact', null),
  ('ai_start', null),
  ('ai_handoff', null),
  ('visit_scheduled', null),
  ('visit_attended', null),
  ('visit_cancelled', null);

create trigger stage_move_rules_set_updated_at
before update on public.stage_move_rules
for each row
execute function public.set_updated_at();

create trigger stage_move_rules_audit
after insert or update or delete on public.stage_move_rules
for each row
execute function public.audit_row_change();

alter table public.stage_move_rules enable row level security;

revoke all on public.stage_move_rules from public, anon, authenticated;
grant select, update (stage_id, updated_by)
on public.stage_move_rules
to authenticated;

create policy stage_move_rules_select_active_staff
on public.stage_move_rules
for select
to authenticated
using (public.current_role_key() is not null);

create policy stage_move_rules_update_settings_edit
on public.stage_move_rules
for update
to authenticated
using (public.has_permission('settings.edit'))
with check (public.has_permission('settings.edit'));

create or replace function public.validate_stage_move_rule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  stage_phase public.pipeline_phase;
  stage_kind public.stage_system_kind;
  stage_active boolean;
  stage_allowed boolean;
begin
  if new.stage_id is null then
    return new;
  end if;

  select stage.phase, stage.system_kind, stage.active
  into stage_phase, stage_kind, stage_active
  from public.pipeline_stages as stage
  where stage.id = new.stage_id;

  if not found or not coalesce(stage_active, false) then
    raise exception using
      errcode = '22023',
      message = 'stage_not_allowed_for_rule';
  end if;

  if new.rule_key in ('new_contact', 'ai_start') then
    stage_allowed :=
      stage_phase = 'presales'::public.pipeline_phase
      and stage_kind is distinct from 'qualified'::public.stage_system_kind
      and stage_kind is distinct from 'disqualified'::public.stage_system_kind;
  else
    stage_allowed :=
      stage_phase = 'sales'::public.pipeline_phase
      and stage_kind is distinct from 'won'::public.stage_system_kind
      and stage_kind is distinct from 'lost'::public.stage_system_kind;
  end if;

  if not coalesce(stage_allowed, false) then
    raise exception using
      errcode = '22023',
      message = 'stage_not_allowed_for_rule';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_stage_move_rule()
from public, anon, authenticated;

create trigger stage_move_rules_validate
before update of stage_id on public.stage_move_rules
for each row
execute function public.validate_stage_move_rule();

create or replace function public.automatic_stage_id(p_rule text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  configured_stage_id uuid;
  default_stage_id uuid;
begin
  select stage.id
  into configured_stage_id
  from public.stage_move_rules as rule
  join public.pipeline_stages as stage
    on stage.id = rule.stage_id
  where rule.rule_key = p_rule
    and stage.active
    and (
      (
        p_rule in ('new_contact', 'ai_start')
        and stage.phase = 'presales'::public.pipeline_phase
        and stage.system_kind is distinct from 'qualified'::public.stage_system_kind
        and stage.system_kind is distinct from 'disqualified'::public.stage_system_kind
      )
      or (
        p_rule in (
          'ai_handoff',
          'visit_scheduled',
          'visit_attended',
          'visit_cancelled'
        )
        and stage.phase = 'sales'::public.pipeline_phase
        and stage.system_kind is distinct from 'won'::public.stage_system_kind
        and stage.system_kind is distinct from 'lost'::public.stage_system_kind
      )
    );

  if configured_stage_id is not null then
    return configured_stage_id;
  end if;

  if p_rule = 'new_contact' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.active
      and stage.system_kind = 'new_lead'::public.stage_system_kind;
  elsif p_rule = 'ai_start' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'ai_handling'::public.stage_system_kind
      and stage.active
    limit 1;
  elsif p_rule = 'ai_handoff' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.phase = 'sales'::public.pipeline_phase
      and stage.active
      and stage.system_kind is distinct from 'won'::public.stage_system_kind
      and stage.system_kind is distinct from 'lost'::public.stage_system_kind
    order by stage.position, stage.id
    limit 1;
  elsif p_rule = 'visit_scheduled' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'visit_scheduled'::public.stage_system_kind
      and stage.active;
  elsif p_rule = 'visit_attended' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'attended'::public.stage_system_kind
      and stage.active;
  elsif p_rule = 'visit_cancelled' then
    select stage.id
    into default_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'negotiating'::public.stage_system_kind
      and stage.active;
  end if;

  return default_stage_id;
end;
$$;

revoke all on function public.automatic_stage_id(text)
from public, anon, authenticated;
grant execute on function public.automatic_stage_id(text)
to authenticated, service_role;


create or replace function public.ingest_inbound_message(
  p_channel_id uuid,
  p_message jsonb,
  p_import boolean default false
)
returns table (
  message_id uuid,
  conversation_id uuid,
  contact_id uuid,
  inserted boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider_message_id text := p_message ->> 'providerMessageId';
  v_chat_jid text := p_message ->> 'chatJid';
  v_phone_e164 text := nullif(p_message ->> 'phoneE164', '');
  v_push_name text := nullif(p_message ->> 'pushName', '');
  v_from_me boolean := coalesce((p_message ->> 'fromMe')::boolean, false);
  v_status public.message_status := case
    when v_from_me and p_message ->> 'status' in ('delivered', 'read')
      then (p_message ->> 'status')::public.message_status
    when v_from_me then 'sent'::public.message_status
    else 'received'::public.message_status
  end;
  v_type public.message_type := coalesce(
    nullif(p_message ->> 'type', ''),
    'unsupported'
  )::public.message_type;
  v_timestamp timestamptz := coalesce(
    nullif(p_message ->> 'timestamp', '')::timestamptz,
    pg_catalog.now()
  );
  v_ad_referral jsonb := nullif(p_message -> 'adReferral', 'null'::jsonb);
  v_location jsonb := nullif(p_message -> 'location', 'null'::jsonb);
  v_has_media boolean := (
    p_message -> 'media' is not null
    and p_message -> 'media' <> 'null'::jsonb
  );
  v_new_lead_stage_id uuid;
  v_source_detail_id uuid;
  v_contact_id uuid;
  v_conversation_id uuid;
  v_message_id uuid;
  v_matched_by_phone boolean := false;
begin
  if v_provider_message_id is null or v_chat_jid is null then
    raise exception using
      errcode = '22023',
      message = 'Inbound message requires providerMessageId and chatJid';
  end if;

  perform pg_catalog.set_config(
    'app.message_import',
    case when p_import then 'on' else 'off' end,
    true
  );
  perform pg_catalog.set_config('app.actor_kind', 'system', true);

  select
    existing_message.id,
    existing_message.conversation_id,
    existing_conversation.contact_id
  into
    v_message_id,
    v_conversation_id,
    v_contact_id
  from public.messages as existing_message
  join public.conversations as existing_conversation
    on existing_conversation.id = existing_message.conversation_id
  where existing_message.channel_id = p_channel_id
    and existing_message.provider_message_id = v_provider_message_id;

  if found then
    return query
    select v_message_id, v_conversation_id, v_contact_id, false;
    return;
  end if;

  if not p_import then
    v_new_lead_stage_id := public.automatic_stage_id('new_contact');

    if v_new_lead_stage_id is null then
      raise exception 'The new_lead pipeline stage is missing';
    end if;
  end if;

  select contact.id
  into v_contact_id
  from public.contacts as contact
  where contact.wa_jid = v_chat_jid
  limit 1;

  if v_contact_id is null and v_phone_e164 is not null then
    select contact.id
    into v_contact_id
    from public.contacts as contact
    where contact.phone_e164 = v_phone_e164
    limit 1;
    v_matched_by_phone := found;
  end if;

  if v_contact_id is null then
    if not p_import then
      select detail.id
      into v_source_detail_id
      from public.source_details as detail
      where detail.source_type = 'nets'
        and detail.label = case
          when v_ad_referral is not null then 'Meta Ads'
          else 'WhatsApp direto'
        end
        and detail.active
      limit 1;
    end if;

    insert into public.contacts (
      name,
      phone_e164,
      wa_jid,
      stage_id,
      stage_entered_at,
      assignee_kind,
      source_type,
      source_detail_id,
      ad_referral
    )
    values (
      case when v_from_me then null else v_push_name end,
      v_phone_e164,
      v_chat_jid,
      case when p_import then null else v_new_lead_stage_id end,
      case when p_import then null else v_timestamp end,
      'none',
      case when p_import then null else 'nets'::public.source_type end,
      case when p_import then null else v_source_detail_id end,
      v_ad_referral
    )
    returning id into v_contact_id;
  else
    update public.contacts as contact
    set
      phone_e164 = case
        when contact.phone_e164 is null
          and v_phone_e164 is not null
          and not exists (
            select 1
            from public.contacts as other_contact
            where other_contact.phone_e164 = v_phone_e164
              and other_contact.id <> contact.id
          )
          then v_phone_e164
        else contact.phone_e164
      end,
      wa_jid = case
        when v_matched_by_phone and contact.wa_jid is null
          then v_chat_jid
        else contact.wa_jid
      end,
      name = coalesce(
        contact.name,
        case when v_from_me then null else v_push_name end
      ),
      ad_referral = coalesce(contact.ad_referral, v_ad_referral),
      stage_id = case
        when not p_import
          and contact.stage_id is null
          and contact.status = 'lead'
          and not v_from_me
          then v_new_lead_stage_id
        else contact.stage_id
      end,
      stage_entered_at = case
        when not p_import
          and contact.stage_id is null
          and contact.status = 'lead'
          and not v_from_me
          then v_timestamp
        else contact.stage_entered_at
      end,
      updated_at = pg_catalog.now()
    where contact.id = v_contact_id;
  end if;

  insert into public.conversations as existing_conversation (
    channel_id,
    contact_id
  )
  values (p_channel_id, v_contact_id)
  on conflict on constraint conversations_channel_id_contact_id_key do update
  set updated_at = pg_catalog.now()
  returning id into v_conversation_id;

  insert into public.messages (
    conversation_id,
    channel_id,
    direction,
    sender_kind,
    sender_user_id,
    type,
    body,
    caption,
    media_mime,
    media_size,
    media_status,
    media_duration_s,
    location,
    provider_message_id,
    status,
    error,
    quoted_message_id,
    quoted_provider_message_id,
    ad_referral,
    wa_timestamp,
    imported
  )
  values (
    v_conversation_id,
    p_channel_id,
    case
      when v_from_me then 'out'::public.message_direction
      else 'in'::public.message_direction
    end,
    case
      when v_from_me then 'user'::public.sender_kind
      else 'contact'::public.sender_kind
    end,
    null,
    v_type,
    p_message ->> 'body',
    p_message ->> 'caption',
    case when v_has_media then p_message #>> '{media,mime}' else null end,
    case
      when v_has_media then
        nullif(p_message #>> '{media,size}', '')::bigint
      else null
    end,
    case
      when v_has_media and p_import then 'failed'::public.media_status
      when v_has_media then 'pending'::public.media_status
      else 'none'::public.media_status
    end,
    case
      when v_has_media then
        nullif(p_message #>> '{media,durationS}', '')::numeric
      else null
    end,
    v_location,
    v_provider_message_id,
    v_status,
    case when v_has_media and p_import then 'history' else null end,
    (
      select quoted.id
      from public.messages as quoted
      where quoted.channel_id = p_channel_id
        and quoted.provider_message_id = coalesce(
          nullif(p_message ->> 'quotedProviderMessageId', ''),
          nullif(p_message ->> 'reactionTargetId', '')
        )
      limit 1
    ),
    coalesce(
      nullif(p_message ->> 'quotedProviderMessageId', ''),
      nullif(p_message ->> 'reactionTargetId', '')
    ),
    v_ad_referral,
    v_timestamp,
    p_import
  )
  on conflict (channel_id, provider_message_id) do nothing
  returning id into v_message_id;

  if v_message_id is null then
    select
      existing_message.id,
      existing_message.conversation_id,
      existing_conversation.contact_id
    into
      v_message_id,
      v_conversation_id,
      v_contact_id
    from public.messages as existing_message
    join public.conversations as existing_conversation
      on existing_conversation.id = existing_message.conversation_id
    where existing_message.channel_id = p_channel_id
      and existing_message.provider_message_id = v_provider_message_id;

    return query
    select v_message_id, v_conversation_id, v_contact_id, false;
    return;
  end if;

  update public.messages as unresolved_message
  set quoted_message_id = v_message_id
  where unresolved_message.channel_id = p_channel_id
    and unresolved_message.quoted_provider_message_id = v_provider_message_id
    and unresolved_message.quoted_message_id is null
    and unresolved_message.id <> v_message_id;

  return query
  select v_message_id, v_conversation_id, v_contact_id, true;
end;
$$;

create or replace function public.start_conversation(
  p_contact_id uuid default null,
  p_phone text default null,
  p_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact_id uuid;
  v_stage_id uuid;
  v_channel_id uuid;
  v_conversation_id uuid;
  v_anonymized_at timestamptz;
  v_phone text;
begin
  if public.current_role_key() is null then
    raise exception using
      errcode = '42501',
      message = 'not_authenticated';
  end if;

  if (p_contact_id is null) = (p_phone is null) then
    raise exception using
      errcode = '22023',
      message = 'contact_or_phone_required';
  end if;

  if p_phone is not null
    and p_phone !~ '^\+[1-9][0-9]{7,14}$'
  then
    raise exception using
      errcode = '22023',
      message = 'invalid_phone';
  end if;

  if p_contact_id is not null then
    v_contact_id := p_contact_id;
  else
    select contact.id
    into v_contact_id
    from public.contacts as contact
    where contact.phone_e164 = p_phone;

    if not found then
      v_stage_id := public.automatic_stage_id('new_contact');

      if v_stage_id is null then
        raise exception using
          errcode = 'P0001',
          message = 'new_lead_stage_missing';
      end if;

      insert into public.contacts (
        name,
        phone_e164,
        stage_id,
        assignee_kind,
        assignee_user_id
      )
      values (
        nullif(pg_catalog.btrim(p_name), ''),
        p_phone,
        v_stage_id,
        'user'::public.assignee_kind,
        auth.uid()
      )
      returning id into v_contact_id;
    end if;
  end if;

  if not coalesce(public.can_see_contact(v_contact_id), false) then
    raise exception using
      errcode = '42501',
      message = 'contact_not_visible';
  end if;

  select contact.anonymized_at, contact.phone_e164
  into v_anonymized_at, v_phone
  from public.contacts as contact
  where contact.id = v_contact_id;

  if not found then
    raise exception using
      errcode = '42501',
      message = 'contact_not_visible';
  end if;

  if v_anonymized_at is not null then
    raise exception using
      errcode = '22023',
      message = 'contact_anonymized';
  end if;

  if v_phone is null then
    raise exception using
      errcode = '22023',
      message = 'contact_without_phone';
  end if;

  select channel.id
  into v_channel_id
  from public.channels as channel
  order by channel.created_at, channel.id
  limit 1;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'no_channel';
  end if;

  insert into public.conversations (channel_id, contact_id, inbox)
  values (v_channel_id, v_contact_id, 'sales'::public.inbox_kind)
  on conflict on constraint conversations_channel_id_contact_id_key
  do nothing;

  select conversation.id
  into v_conversation_id
  from public.conversations as conversation
  where conversation.channel_id = v_channel_id
    and conversation.contact_id = v_contact_id;

  return v_conversation_id;
end;
$$;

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
      target_stage_id := public.automatic_stage_id('ai_handoff');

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

create or replace function public.schedule_visit(
  p_contact_id uuid,
  p_starts_at timestamptz,
  p_seller_id uuid default null,
  p_product_id uuid default null,
  p_duration_min smallint default 60,
  p_send_reminder_m6 boolean default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  contact_stage_kind public.stage_system_kind;
  visit_stage_id uuid;
  seller_id uuid;
  visit_id uuid;
  send_reminder_m6 boolean;
  m6_enabled boolean;
  planned_at timestamptz := pg_catalog.now();
begin
  if not coalesce(public.can_see_contact(p_contact_id), false) then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  if p_starts_at is null or p_starts_at <= planned_at then
    raise exception using
      errcode = '22023',
      message = 'Visit must be scheduled in the future';
  end if;

  if p_duration_min is null or p_duration_min not between 15 and 240 then
    raise exception using
      errcode = '22023',
      message = 'Visit duration must be between 15 and 240 minutes';
  end if;

  if not public.visit_fits_opening_hours(
    p_starts_at,
    p_duration_min::integer
  ) then
    raise exception using
      errcode = '22023',
      message = 'Visit outside opening hours';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = p_contact_id
  for update;

  if not found
    or not coalesce(public.can_see_contact(p_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_stage_kind = 'won'::public.stage_system_kind then
    raise exception using
      errcode = '22023',
      message = 'Won contacts cannot schedule visits';
  end if;

  if exists (
    select 1
    from public.visits as visit
    where visit.contact_id = p_contact_id
      and visit.status = 'scheduled'::public.visit_status
  ) then
    raise exception using
      errcode = '22023',
      message = 'Contact already has a scheduled visit';
  end if;

  seller_id := coalesce(
    p_seller_id,
    contact_record.assignee_user_id,
    auth.uid()
  );

  if not exists (
    select 1
    from public.profiles as seller
    where seller.id = seller_id
      and seller.active
      and seller.role_key is not null
  ) then
    raise exception using
      errcode = '22023',
      message = 'Seller must be active';
  end if;

  if seller_id is distinct from auth.uid()
    and not public.has_permission('contacts.reassign')
  then
    raise exception using
      errcode = '42501',
      message = 'Scheduling for another seller requires contacts.reassign';
  end if;

  if contact_record.assignee_user_id is distinct from seller_id
    or contact_record.assignee_kind is distinct from 'user'::public.assignee_kind
  then
    update public.contacts
    set assignee_kind = 'user'::public.assignee_kind,
        assignee_user_id = seller_id
    where id = p_contact_id;
  end if;

  if p_product_id is not null
    and not exists (
      select 1
      from public.products as product
      where product.id = p_product_id
        and product.active
    )
  then
    raise exception using
      errcode = '22023',
      message = 'Product must be active';
  end if;

  visit_stage_id := public.automatic_stage_id('visit_scheduled');

  if visit_stage_id is null then
    raise exception using
      errcode = '22023',
      message = 'Visit scheduled stage must be active';
  end if;

  select message.enabled
  into m6_enabled
  from public.automation_messages as message
  where message.code = 'M6'::public.automation_code;

  send_reminder_m6 := coalesce(p_send_reminder_m6, m6_enabled, false);

  insert into public.visits (
    contact_id,
    seller_id,
    product_id,
    starts_at,
    duration_min,
    created_by_kind,
    created_by,
    notes,
    send_reminder_m6
  )
  values (
    p_contact_id,
    seller_id,
    p_product_id,
    p_starts_at,
    p_duration_min,
    'user'::public.visit_created_by_kind,
    auth.uid(),
    p_notes,
    send_reminder_m6
  )
  returning id into visit_id;

  perform public.move_contact_stage(p_contact_id, visit_stage_id);

  perform public.add_visit_scheduled_messages(
    visit_id,
    p_contact_id,
    p_starts_at,
    planned_at,
    send_reminder_m6
  );

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    p_contact_id,
    'visit_scheduled'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'visit_id', visit_id,
      'starts_at', p_starts_at,
      'seller_id', seller_id,
      'product_id', p_product_id,
      'send_reminder_m6', send_reminder_m6
    ),
    'user'::public.actor_kind,
    auth.uid()
  );

  return visit_id;
end;
$$;

create or replace function public.reschedule_visit(
  p_visit_id uuid,
  p_starts_at timestamptz,
  p_seller_id uuid default null,
  p_send_reminder_m6 boolean default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_visit public.visits%rowtype;
  contact_record public.contacts%rowtype;
  visit_contact_id uuid;
  seller_id uuid;
  new_visit_id uuid;
  visit_stage_id uuid;
  send_reminder_m6 boolean;
  planned_at timestamptz := pg_catalog.now();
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
  into old_visit
  from public.visits as visit
  where visit.id = p_visit_id
  for update;

  if not found
    or old_visit.contact_id is distinct from visit_contact_id
    or not coalesce(public.can_see_contact(old_visit.contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  if old_visit.status <> 'scheduled'::public.visit_status then
    raise exception using
      errcode = '22023',
      message = 'Visit is not scheduled';
  end if;

  if p_starts_at is null or p_starts_at <= planned_at then
    raise exception using
      errcode = '22023',
      message = 'Visit must be scheduled in the future';
  end if;

  if not public.visit_fits_opening_hours(
    p_starts_at,
    old_visit.duration_min::integer
  ) then
    raise exception using
      errcode = '22023',
      message = 'Visit outside opening hours';
  end if;

  seller_id := coalesce(p_seller_id, old_visit.seller_id);

  if not exists (
    select 1
    from public.profiles as seller
    where seller.id = seller_id
      and seller.active
      and seller.role_key is not null
  ) then
    raise exception using
      errcode = '22023',
      message = 'Seller must be active';
  end if;

  if seller_id is distinct from auth.uid()
    and not public.has_permission('contacts.reassign')
  then
    raise exception using
      errcode = '42501',
      message = 'Scheduling for another seller requires contacts.reassign';
  end if;

  if contact_record.assignee_user_id is distinct from seller_id
    or contact_record.assignee_kind is distinct from 'user'::public.assignee_kind
  then
    update public.contacts
    set assignee_kind = 'user'::public.assignee_kind,
        assignee_user_id = seller_id
    where id = old_visit.contact_id;
  end if;

  send_reminder_m6 :=
    coalesce(p_send_reminder_m6, old_visit.send_reminder_m6);

  visit_stage_id := public.automatic_stage_id('visit_scheduled');

  if visit_stage_id is null then
    raise exception using
      errcode = '22023',
      message = 'Visit scheduled stage must be active';
  end if;

  update public.visits
  set status = 'rescheduled'::public.visit_status
  where id = p_visit_id;

  update public.scheduled_messages
  set status = 'cancelled'::public.scheduled_message_status,
      skip_reason = 'rescheduled'
  where visit_id = p_visit_id
    and status = 'scheduled'::public.scheduled_message_status;

  insert into public.visits (
    contact_id,
    seller_id,
    product_id,
    starts_at,
    duration_min,
    created_by_kind,
    created_by,
    notes,
    send_reminder_m6
  )
  values (
    old_visit.contact_id,
    seller_id,
    old_visit.product_id,
    p_starts_at,
    old_visit.duration_min,
    'user'::public.visit_created_by_kind,
    auth.uid(),
    old_visit.notes,
    send_reminder_m6
  )
  returning id into new_visit_id;

  update public.visits
  set rescheduled_to = new_visit_id
  where id = p_visit_id;

  perform public.move_contact_stage(old_visit.contact_id, visit_stage_id);

  perform public.add_visit_scheduled_messages(
    new_visit_id,
    old_visit.contact_id,
    p_starts_at,
    planned_at,
    send_reminder_m6
  );

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    old_visit.contact_id,
    'visit_scheduled'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'visit_id', new_visit_id,
      'starts_at', p_starts_at,
      'seller_id', seller_id,
      'product_id', old_visit.product_id,
      'send_reminder_m6', send_reminder_m6,
      'rescheduled_from', p_visit_id
    ),
    'user'::public.actor_kind,
    auth.uid()
  );

  return new_visit_id;
end;
$$;

create or replace function public.ai_schedule_visit(
  p_contact_id uuid,
  p_starts_at timestamptz,
  p_product_id uuid default null
)
returns table (
  visit_id uuid,
  starts_at timestamptz,
  seller_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  contact_stage_kind public.stage_system_kind;
  visit_stage_id uuid;
  selected_seller_id uuid;
  created_visit_id uuid;
  send_reminder_m6 boolean;
begin
  perform pg_catalog.set_config('app.actor_kind', 'ai', true);

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = p_contact_id
  for update;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'contact_not_found';
  end if;

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_stage_kind in (
    'won'::public.stage_system_kind,
    'lost'::public.stage_system_kind
  ) then
    raise exception using
      errcode = '22023',
      message = 'contact_closed';
  end if;

  if contact_record.in_goiania is not true then
    if contact_record.city is null
      or pg_catalog.btrim(contact_record.city) = ''
    then
      raise exception using
        errcode = '22023',
        message = 'city_unknown';
    end if;

    if not exists (
      select 1
      from public.ai_settings as settings
      cross join lateral pg_catalog.unnest(settings.visit_cities)
        as configured_city(value)
      where public.normalize_city_name(configured_city.value)
        = public.normalize_city_name(contact_record.city)
    ) then
      raise exception using
        errcode = '22023',
        message = 'other_city';
    end if;
  end if;

  if p_starts_at is null or p_starts_at <= pg_catalog.now() then
    raise exception using
      errcode = '22023',
      message = 'in_past';
  end if;

  if public.visit_fits_opening_hours(p_starts_at, 60) is not true then
    raise exception using
      errcode = '22023',
      message = 'outside_opening_hours';
  end if;

  if exists (
    select 1
    from public.visits as visit
    where visit.contact_id = p_contact_id
      and visit.status = 'scheduled'::public.visit_status
  ) then
    raise exception using
      errcode = '22023',
      message = 'already_scheduled';
  end if;

  if p_product_id is not null
    and not exists (
      select 1
      from public.products as product
      where product.id = p_product_id
        and product.active
    )
  then
    raise exception using
      errcode = '22023',
      message = 'product_inactive';
  end if;

  if contact_record.assignee_kind = 'user'::public.assignee_kind
    and exists (
      select 1
      from public.profiles as profile
      where profile.id = contact_record.assignee_user_id
        and profile.active
    )
  then
    selected_seller_id := contact_record.assignee_user_id;
  else
    selected_seller_id := public.pick_round_robin_seller();
  end if;

  if selected_seller_id is null then
    raise exception using
      errcode = '22023',
      message = 'no_seller';
  end if;

  visit_stage_id := public.automatic_stage_id('visit_scheduled');

  if visit_stage_id is null then
    raise exception using
      errcode = '22023',
      message = 'visit_stage_missing';
  end if;

  select coalesce(message.enabled, false)
  into send_reminder_m6
  from public.automation_messages as message
  where message.code = 'M6'::public.automation_code;
  send_reminder_m6 := coalesce(send_reminder_m6, false);

  insert into public.visits (
    contact_id,
    seller_id,
    product_id,
    starts_at,
    duration_min,
    created_by_kind,
    created_by,
    send_reminder_m6
  )
  values (
    p_contact_id,
    selected_seller_id,
    p_product_id,
    p_starts_at,
    60,
    'ai'::public.visit_created_by_kind,
    null,
    send_reminder_m6
  )
  returning id into created_visit_id;

  if contact_record.stage_id is distinct from visit_stage_id then
    update public.contacts
    set stage_id = visit_stage_id
    where id = p_contact_id;
  end if;

  perform public.add_visit_scheduled_messages(
    created_visit_id,
    p_contact_id,
    p_starts_at,
    pg_catalog.now(),
    send_reminder_m6
  );

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    p_contact_id,
    'visit_scheduled'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'visit_id', created_visit_id,
      'starts_at', p_starts_at,
      'seller_id', selected_seller_id,
      'product_id', p_product_id,
      'send_reminder_m6', send_reminder_m6
    ),
    'ai'::public.actor_kind,
    null
  );

  return query
  select created_visit_id, p_starts_at, selected_seller_id;
end;
$$;

create or replace function public.cancel_visit(
  p_visit_id uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  visit_record public.visits%rowtype;
  contact_record public.contacts%rowtype;
  visit_contact_id uuid;
  contact_stage_kind public.stage_system_kind;
  negotiating_stage_id uuid;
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

  update public.visits
  set status = 'cancelled'::public.visit_status,
      cancel_reason = p_reason
  where id = p_visit_id;

  update public.scheduled_messages
  set status = 'cancelled'::public.scheduled_message_status,
      skip_reason = 'visit_cancelled'
  where visit_id = p_visit_id
    and status = 'scheduled'::public.scheduled_message_status;

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_record.stage_id = public.automatic_stage_id('visit_scheduled')
    or contact_stage_kind = 'visit_scheduled'::public.stage_system_kind
  then
    negotiating_stage_id := public.automatic_stage_id('visit_cancelled');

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
    'visit_cancelled'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'visit_id', p_visit_id,
      'reason', p_reason
    ),
    'user'::public.actor_kind,
    auth.uid()
  );
end;
$$;

create or replace function public.mark_visit_attended(p_visit_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  visit_record public.visits%rowtype;
  contact_record public.contacts%rowtype;
  visit_contact_id uuid;
  store_timezone text;
  contact_stage_kind public.stage_system_kind;
  attended_stage_id uuid;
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

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_stage_kind is distinct from 'won'::public.stage_system_kind then
    attended_stage_id := public.automatic_stage_id('visit_attended');

    if attended_stage_id is null then
      raise exception using
        errcode = '22023',
        message = 'Attended stage must be active';
    end if;
  end if;

  update public.visits
  set status = 'attended'::public.visit_status
  where id = p_visit_id;

  update public.scheduled_messages
  set status = 'cancelled'::public.scheduled_message_status,
      skip_reason = 'visit_closed'
  where visit_id = p_visit_id
    and status = 'scheduled'::public.scheduled_message_status;

  if contact_stage_kind is distinct from 'won'::public.stage_system_kind then
    perform public.move_contact_stage(
      visit_record.contact_id,
      attended_stage_id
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
    'visit_attended'::public.activity_type,
    pg_catalog.jsonb_build_object('visit_id', p_visit_id),
    'user'::public.actor_kind,
    auth.uid()
  );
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

  if contact_record.stage_id = public.automatic_stage_id('visit_scheduled')
    or contact_stage_kind = 'visit_scheduled'::public.stage_system_kind
  then
    negotiating_stage_id := public.automatic_stage_id('visit_cancelled');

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
      and (
        new_stage.system_kind = 'visit_scheduled'::public.stage_system_kind
        or new_stage.id = public.automatic_stage_id('visit_scheduled')
      )
  ) then
    raise exception using
      errcode = '22023',
      message = 'Disqualified contacts cannot schedule visits';
  end if;

  return new;
end;
$$;
