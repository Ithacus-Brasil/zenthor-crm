insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values ('media', 'media', false, 52428800, null)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = null;

create policy media_select_authenticated
on storage.objects
for select
to authenticated
using (
  bucket_id = 'media'
  and case
    when (storage.foldername(name))[1]
      ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_see_conversation(
        ((storage.foldername(name))[1])::uuid
      )
    else false
  end
);

create policy media_insert_authenticated
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'media'
  and case
    when (storage.foldername(name))[1]
      ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_see_conversation(
        ((storage.foldername(name))[1])::uuid
      )
    else false
  end
);

create or replace function public.apply_message_status(
  p_channel_id uuid,
  p_provider_message_id text,
  p_status public.message_status
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_rank integer;
begin
  target_rank := case p_status
    when 'sent' then 2
    when 'delivered' then 3
    when 'read' then 4
    else null
  end;

  if target_rank is null then
    return false;
  end if;

  update public.messages as message
  set
    status = p_status,
    updated_at = pg_catalog.now()
  where message.channel_id = p_channel_id
    and message.provider_message_id = p_provider_message_id
    and message.status in ('queued', 'sending', 'sent', 'delivered', 'read')
    and case message.status
      when 'queued' then 0
      when 'sending' then 1
      when 'sent' then 2
      when 'delivered' then 3
      when 'read' then 4
      else null
    end < target_rank;

  return found;
end;
$$;

revoke all on function public.apply_message_status(
  uuid,
  text,
  public.message_status
) from public, anon, authenticated;
grant execute on function public.apply_message_status(
  uuid,
  text,
  public.message_status
) to service_role;

create or replace function public.ingest_inbound_message(
  p_channel_id uuid,
  p_message jsonb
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

  perform pg_catalog.set_config('app.actor_kind', 'system', true);

  select stage.id
  into v_new_lead_stage_id
  from public.pipeline_stages as stage
  where stage.system_kind = 'new_lead';

  if v_new_lead_stage_id is null then
    raise exception 'The new_lead pipeline stage is missing';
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
      v_new_lead_stage_id,
      v_timestamp,
      'none',
      'nets',
      v_source_detail_id,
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
        when contact.stage_id is null
          and contact.status = 'lead'
          and not v_from_me
          then v_new_lead_stage_id
        else contact.stage_id
      end,
      stage_entered_at = case
        when contact.stage_id is null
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
    quoted_message_id,
    ad_referral,
    wa_timestamp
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
    (
      select quoted.id
      from public.messages as quoted
      where quoted.channel_id = p_channel_id
        and quoted.provider_message_id =
          coalesce(
            p_message ->> 'quotedProviderMessageId',
            p_message ->> 'reactionTargetId'
          )
      limit 1
    ),
    v_ad_referral,
    v_timestamp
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

  return query
  select v_message_id, v_conversation_id, v_contact_id, true;
end;
$$;

revoke all on function public.ingest_inbound_message(uuid, jsonb)
from public, anon, authenticated;
grant execute on function public.ingest_inbound_message(uuid, jsonb)
to service_role;
