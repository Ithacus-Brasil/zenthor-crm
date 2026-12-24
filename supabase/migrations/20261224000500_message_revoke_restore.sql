create or replace function public.prevent_deleted_message_content_restore()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if pg_catalog.current_setting('app.message_restore', true) = 'on' then
    return new;
  end if;

  new.body := null;
  new.caption := null;
  new.transcript := null;
  new.location := null;
  new.media_path := null;
  new.source_media_id := null;
  new.saved_file_id := null;
  new.media_file_name := null;
  new.media_size := null;
  new.media_duration_s := null;
  new.edited_body_history := '[]'::jsonb;

  return new;
end;
$$;

create or replace function public.refresh_latest_message_preview()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  latest_message public.messages;
  preview text;
begin
  perform 1
  from public.conversations as conversation
  where conversation.id = new.conversation_id
  for update;

  if not found then
    return new;
  end if;

  select message.*
  into latest_message
  from public.messages as message
  where message.conversation_id = new.conversation_id
    and message.sender_kind <> 'system'
    and message.type <> 'reaction'
  order by message.created_at desc, message.seq desc
  limit 1;

  if not found or latest_message.id is distinct from new.id then
    return new;
  end if;

  preview := case
    when new.deleted_at is not null then 'Mensagem apagada'
    else pg_catalog.left(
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
    )
  end;

  update public.conversations as conversation
  set
    last_message_preview = preview,
    last_message_direction = new.direction
  where conversation.id = new.conversation_id;

  return new;
end;
$$;

create or replace function public.restore_message_after_failed_revoke(
  p_message_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_record public.messages%rowtype;
  deleted_content public.message_deleted_contents%rowtype;
  contact_is_anonymized boolean;
  restored_at timestamptz := pg_catalog.now();
begin
  select message.*
  into message_record
  from public.messages as message
  where message.id = p_message_id
  for update;

  if not found
    or message_record.deleted_at is null
    or message_record.deleted_by_kind is distinct from 'user'
  then
    return false;
  end if;

  select contact.anonymized_at is not null
  into contact_is_anonymized
  from public.conversations as conversation
  join public.contacts as contact
    on contact.id = conversation.contact_id
  where conversation.id = message_record.conversation_id
  for share of contact;

  if not found or contact_is_anonymized then
    return false;
  end if;

  select deleted.*
  into deleted_content
  from public.message_deleted_contents as deleted
  where deleted.message_id = p_message_id
  for update;

  if not found then
    return false;
  end if;

  perform pg_catalog.set_config('app.message_restore', 'on', true);

  update public.messages as message
  set
    body = deleted_content.body,
    caption = deleted_content.caption,
    transcript = deleted_content.transcript,
    location = deleted_content.location,
    media_path = deleted_content.media_path,
    source_media_id = deleted_content.source_media_id,
    saved_file_id = deleted_content.saved_file_id,
    media_mime = deleted_content.media_mime,
    media_file_name = deleted_content.media_file_name,
    media_size = deleted_content.media_size,
    media_duration_s = deleted_content.media_duration_s,
    edited_body_history = coalesce(
      deleted_content.edited_body_history,
      '[]'::jsonb
    ),
    deleted_at = null,
    deleted_by_kind = null,
    deleted_by_user_id = null,
    error = case
      when message.error = 'delete_failed' then null
      else message.error
    end
  where message.id = message_record.id;

  perform pg_catalog.set_config('app.message_restore', 'off', true);

  delete from public.message_deleted_contents as deleted
  where deleted.message_id = message_record.id;

  insert into public.audit_log (table_name, record_id, action, old, new)
  values (
    'messages',
    message_record.id::text,
    'delete_for_everyone_failed',
    pg_catalog.jsonb_build_object(
      'deleted_by_user_id', message_record.deleted_by_user_id,
      'deleted_at', message_record.deleted_at
    ),
    pg_catalog.jsonb_build_object('restored_at', restored_at)
  );

  return true;
end;
$$;

revoke all on function public.restore_message_after_failed_revoke(uuid)
from public, anon, authenticated;
grant execute on function public.restore_message_after_failed_revoke(uuid)
to service_role;

do $$
declare
  candidate record;
begin
  for candidate in
    select message.id
    from public.messages as message
    where message.error = 'delete_failed'
      and message.deleted_at is not null
  loop
    perform public.restore_message_after_failed_revoke(candidate.id);
  end loop;
end;
$$;
