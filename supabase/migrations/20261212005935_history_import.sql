alter table public.messages
add column imported boolean not null default false;

alter table public.messages
add column quoted_provider_message_id text;

create index messages_unresolved_quote_target_idx
on public.messages (channel_id, quoted_provider_message_id)
where quoted_message_id is null
  and quoted_provider_message_id is not null;

create or replace function public.record_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_ts timestamptz := coalesce(new.wa_timestamp, new.created_at);
  response_ts timestamptz := coalesce(new.wa_timestamp, pg_catalog.now());
  conversation_contact_id uuid;
  preview text;
begin
  select conversation.contact_id
  into conversation_contact_id
  from public.conversations as conversation
  where conversation.id = new.conversation_id;

  preview := pg_catalog.left(
    coalesce(
      nullif(new.body, ''),
      nullif(new.caption, ''),
      case new.type
        when 'image' then '📷 Foto'
        when 'video' then '🎥 Vídeo'
        when 'audio' then '🎤 Áudio'
        when 'document' then '📄 Documento'
        when 'location' then '📍 Localização'
        when 'sticker' then 'Figurinha'
        when 'reaction' then 'Reação'
        when 'unsupported' then 'Mensagem não suportada'
        else null
      end
    ),
    140
  );

  update public.conversations as conversation
  set
    last_message_at = greatest(
      coalesce(conversation.last_message_at, message_ts),
      message_ts
    ),
    last_message_preview = case
      when message_ts >= coalesce(
        conversation.last_message_at,
        '-infinity'::timestamptz
      )
        then preview
      else conversation.last_message_preview
    end,
    last_message_direction = case
      when message_ts >= coalesce(
        conversation.last_message_at,
        '-infinity'::timestamptz
      )
        then new.direction
      else conversation.last_message_direction
    end,
    unread_count = conversation.unread_count + case
      when new.direction = 'in'
        and pg_catalog.current_setting('app.message_import', true)
          is distinct from 'on'
        then 1
      else 0
    end
  where conversation.id = new.conversation_id;

  update public.contacts as contact
  set
    first_inbound_at = case
      when new.direction = 'in'
        then least(coalesce(contact.first_inbound_at, message_ts), message_ts)
      else contact.first_inbound_at
    end,
    last_inbound_at = case
      when new.direction = 'in'
        then greatest(coalesce(contact.last_inbound_at, message_ts), message_ts)
      else contact.last_inbound_at
    end,
    last_outbound_at = case
      when new.direction = 'out'
        then greatest(coalesce(contact.last_outbound_at, message_ts), message_ts)
      else contact.last_outbound_at
    end,
    first_response_at = case
      when not new.imported
        and new.status in ('sent', 'delivered', 'read')
        and new.direction = 'out'
        and new.sender_kind in ('user', 'ai')
        and contact.first_inbound_at is not null
        and contact.first_response_at is null
        and response_ts >= contact.first_inbound_at
        then response_ts
      else contact.first_response_at
    end
  where contact.id = conversation_contact_id;

  if new.status = 'queued' then
    perform pg_catalog.pg_notify('outbound', new.id::text);
  end if;

  return new;
end;
$$;

create or replace function public.record_message_status_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  response_ts timestamptz := coalesce(new.wa_timestamp, pg_catalog.now());
begin
  if not new.imported
    and old.status in ('queued', 'sending', 'failed')
    and new.status in ('sent', 'delivered', 'read')
    and new.direction = 'out'
    and new.sender_kind in ('user', 'ai')
  then
    update public.contacts as contact
    set first_response_at = response_ts
    from public.conversations as conversation
    where conversation.id = new.conversation_id
      and contact.id = conversation.contact_id
      and contact.first_inbound_at is not null
      and contact.first_response_at is null
      and response_ts >= contact.first_inbound_at;
  end if;

  return new;
end;
$$;

drop function public.ingest_inbound_message(uuid, jsonb);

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
    select stage.id
    into v_new_lead_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'new_lead';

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

revoke all on function public.ingest_inbound_message(
  uuid,
  jsonb,
  boolean
) from public, anon, authenticated;
grant execute on function public.ingest_inbound_message(
  uuid,
  jsonb,
  boolean
) to service_role;

create or replace function public.apply_history_contacts(
  p_channel_id uuid,
  p_contacts jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
begin
  update public.contacts as contact
  set
    name = history_contact.item ->> 'name',
    updated_at = pg_catalog.now()
  from pg_catalog.jsonb_array_elements(coalesce(p_contacts, '[]'::jsonb))
    as history_contact(item)
  where contact.name is null
    and contact.wa_jid = history_contact.item ->> 'jid'
    and exists (
      select 1
      from public.conversations as conversation
      where conversation.channel_id = p_channel_id
        and conversation.contact_id = contact.id
    )
    and pg_catalog.jsonb_typeof(history_contact.item -> 'name') = 'string';

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function public.apply_history_contacts(uuid, jsonb)
from public, anon, authenticated;
grant execute on function public.apply_history_contacts(uuid, jsonb)
to service_role;

create or replace function public.apply_history_unread(
  p_channel_id uuid,
  p_chats jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  updated_count integer;
begin
  update public.conversations as conversation
  set
    unread_count = greatest(
      0,
      (history_chat.item ->> 'unreadCount')::integer
    ),
    updated_at = pg_catalog.now()
  from public.contacts as contact,
    pg_catalog.jsonb_array_elements(coalesce(p_chats, '[]'::jsonb))
      as history_chat(item)
  where conversation.channel_id = p_channel_id
    and conversation.contact_id = contact.id
    and contact.wa_jid = history_chat.item ->> 'jid'
    and history_chat.item ->> 'unreadCount' is not null
    and not exists (
      select 1
      from public.messages as message
      where message.conversation_id = conversation.id
        and not message.imported
    );

  get diagnostics updated_count = row_count;
  return updated_count;
end;
$$;

revoke all on function public.apply_history_unread(uuid, jsonb)
from public, anon, authenticated;
grant execute on function public.apply_history_unread(uuid, jsonb)
to service_role;
