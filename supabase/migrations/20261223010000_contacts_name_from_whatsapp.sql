alter table public.contacts
  add column name_from_whatsapp boolean not null default false;

create or replace function public.clear_contact_name_from_whatsapp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.name is distinct from old.name
    and new.name_from_whatsapp is not distinct from old.name_from_whatsapp
  then
    new.name_from_whatsapp := false;
  end if;

  return new;
end;
$$;

revoke all on function public.clear_contact_name_from_whatsapp()
from public, anon, authenticated;

create trigger contacts_clear_name_from_whatsapp
before update on public.contacts
for each row
execute function public.clear_contact_name_from_whatsapp();

update public.contacts as contact
set name_from_whatsapp = true
where contact.name is not null
  and contact.assignee_kind <> 'user'::public.assignee_kind
  and exists (
    select 1
    from public.conversations as conversation
    join public.messages as message
      on message.conversation_id = conversation.id
    where conversation.contact_id = contact.id
      and message.direction = 'in'::public.message_direction
      and message.created_at between
          contact.created_at - interval '1 minute'
          and contact.created_at + interval '1 minute'
  )
  and not exists (
    select 1
    from public.conversations as conversation
    join public.messages as message
      on message.conversation_id = conversation.id
    where conversation.contact_id = contact.id
      and message.direction = 'in'::public.message_direction
      and message.body is not null
      and pg_catalog.strpos(
        pg_catalog.lower(message.body),
        pg_catalog.lower(contact.name)
      ) > 0
  );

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
      name_from_whatsapp,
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
      (not v_from_me and v_push_name is not null),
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
      name_from_whatsapp = case
        when contact.name is null
          and not v_from_me
          and v_push_name is not null
          then true
        else contact.name_from_whatsapp
      end,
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
