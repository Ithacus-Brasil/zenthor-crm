insert into public.permissions (
  key,
  description,
  area,
  label_pt,
  description_pt,
  position
)
values
  (
    'messages.view_deleted',
    'View the original contents of deleted messages',
    'contacts',
    'Ver mensagens apagadas',
    'Vê o conteúdo original de mensagens apagadas.',
    8
  ),
  (
    'messages.manage_all',
    'Edit and delete all outbound messages',
    'contacts',
    'Gerenciar mensagens de todos',
    'Edita e apaga mensagens da IA e de colegas.',
    9
  )
on conflict (key) do update
set
  description = excluded.description,
  area = excluded.area,
  label_pt = excluded.label_pt,
  description_pt = excluded.description_pt,
  position = excluded.position;

insert into public.role_permissions (role_key, permission_key)
values
  ('manager', 'messages.view_deleted'),
  ('manager', 'messages.manage_all'),
  ('admin', 'messages.view_deleted'),
  ('admin', 'messages.manage_all')
on conflict (role_key, permission_key) do nothing;

alter table public.messages
  add column deleted_at timestamptz,
  add column deleted_by_kind text
    check (deleted_by_kind in ('user', 'contact')),
  add column deleted_by_user_id uuid
    references public.profiles (id) on delete set null,
  add column sent_at timestamptz,
  add column delivered_at timestamptz,
  add column read_at timestamptz;

alter table public.messages
  add constraint messages_deleted_actor_consistency
  check ((deleted_at is null) = (deleted_by_kind is null));

create table public.message_deleted_contents (
  message_id uuid primary key
    references public.messages (id) on delete cascade,
  body text,
  caption text,
  transcript text,
  location jsonb,
  media_path text,
  source_media_id uuid
    references public.product_media (id) on delete set null,
  saved_file_id uuid
    references public.saved_files (id) on delete set null,
  media_mime text,
  media_file_name text,
  media_size bigint,
  media_duration_s numeric(10, 3),
  edited_body_history jsonb not null default '[]'::jsonb,
  deleted_at timestamptz not null
);

alter table public.message_deleted_contents enable row level security;

create index messages_media_path_idx
on public.messages (media_path)
where media_path is not null;

create index message_deleted_contents_media_path_idx
on public.message_deleted_contents (media_path)
where media_path is not null;

create or replace function public.purge_deleted_message_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.media_path is not null
    and not exists (
      select 1
      from public.messages as message
      where message.media_path = old.media_path
    )
    and not exists (
      select 1
      from public.message_deleted_contents as deleted_content
      where deleted_content.media_path = old.media_path
    )
  then
    perform public.enqueue_job(
      'media.purge',
      pg_catalog.jsonb_build_object(
        'bucket', 'media',
        'paths', pg_catalog.jsonb_build_array(old.media_path)
      ),
      pg_catalog.now(),
      'media.purge:deleted-message:' || old.message_id::text
    );
  end if;

  return old;
end;
$$;

revoke all on function public.purge_deleted_message_media()
from public, anon, authenticated;

create trigger message_deleted_contents_purge_media
after delete on public.message_deleted_contents
for each row
execute function public.purge_deleted_message_media();

create index jobs_message_revoke_payload_message_id_idx
on public.jobs ((payload ->> 'message_id'))
where type = 'message.revoke';

create or replace function public.cleanup_message_revoke_job_before_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.jobs as job
  where job.type = 'message.revoke'
    and job.payload ->> 'message_id' = old.id::text
    and job.status in (
      'pending'::public.job_status,
      'failed'::public.job_status,
      'done'::public.job_status
    );

  update public.jobs as job
  set
    status = 'failed'::public.job_status,
    attempts = job.max_attempts,
    last_error = 'message deleted',
    payload = '{}'::jsonb,
    locked_at = null,
    locked_by = null,
    updated_at = pg_catalog.now()
  where job.type = 'message.revoke'
    and job.payload ->> 'message_id' = old.id::text
    and job.status = 'running'::public.job_status;

  return old;
end;
$$;

revoke all on function public.cleanup_message_revoke_job_before_delete()
from public, anon, authenticated;

create trigger messages_cleanup_revoke_job_before_delete
before delete on public.messages
for each row
execute function public.cleanup_message_revoke_job_before_delete();

revoke all on table public.message_deleted_contents
from public, anon, authenticated;
grant select on table public.message_deleted_contents to authenticated;
grant all on table public.message_deleted_contents to service_role;

create policy message_deleted_contents_select_authorized
on public.message_deleted_contents
for select
to authenticated
using (
  public.has_permission('messages.view_deleted')
  and exists (
    select 1
    from public.messages as message
    where message.id = message_deleted_contents.message_id
      and public.can_see_conversation(message.conversation_id)
  )
);

create or replace function public.set_message_status_timestamps()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed_at timestamptz := pg_catalog.now();
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  if new.status in (
    'sent'::public.message_status,
    'delivered'::public.message_status,
    'read'::public.message_status
  ) then
    new.sent_at := coalesce(new.sent_at, changed_at);
  end if;

  if new.status in (
    'delivered'::public.message_status,
    'read'::public.message_status
  ) then
    new.delivered_at := coalesce(new.delivered_at, changed_at);
  end if;

  if new.status = 'read'::public.message_status then
    new.read_at := coalesce(new.read_at, changed_at);
  end if;

  return new;
end;
$$;

revoke all on function public.set_message_status_timestamps()
from public, anon, authenticated;

create trigger messages_set_status_timestamps
before update of status on public.messages
for each row
execute function public.set_message_status_timestamps();

create or replace function public.is_message_media_path_referenced(
  p_name text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.messages as message
    where message.media_path = p_name
  )
  or exists (
    select 1
    from public.message_deleted_contents as deleted_content
    where deleted_content.media_path = p_name
  );
$$;

revoke all on function public.is_message_media_path_referenced(text)
from public, anon, authenticated;
grant execute on function public.is_message_media_path_referenced(text)
to service_role;

create or replace function public.can_see_message_media_folder(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations as conversation
    where conversation.id::text = pg_catalog.split_part(p_name, '/', 1)
      and public.can_see_conversation(conversation.id)
  );
$$;

revoke all on function public.can_see_message_media_folder(text)
from public, anon, authenticated;

create or replace function public.can_read_message_media_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.messages as message
    where message.media_path = p_name
      and message.deleted_at is null
      and public.can_see_conversation(message.conversation_id)
  )
  or exists (
    select 1
    from public.message_deleted_contents as deleted_content
    join public.messages as message
      on message.id = deleted_content.message_id
    where deleted_content.media_path = p_name
      and public.has_permission('messages.view_deleted')
      and public.can_see_conversation(message.conversation_id)
  )
  or (
    exists (
      select 1
      from storage.objects as storage_object
      where storage_object.bucket_id = 'media'
        and storage_object.name = p_name
        and storage_object.owner_id = auth.uid()::text
    )
    and public.can_see_message_media_folder(p_name)
    and not public.is_message_media_path_referenced(p_name)
  );
$$;

revoke all on function public.can_read_message_media_path(text)
from public, anon, authenticated;
grant execute on function public.can_read_message_media_path(text)
to authenticated;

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
  set last_message_preview = preview
  where conversation.id = new.conversation_id;

  return new;
end;
$$;

revoke all on function public.refresh_latest_message_preview()
from public, anon, authenticated;

create trigger messages_refresh_latest_preview_after_delete
after update of deleted_at on public.messages
for each row
when (old.deleted_at is distinct from new.deleted_at)
execute function public.refresh_latest_message_preview();

create or replace function public.move_message_to_deleted(
  p_message_id uuid,
  p_kind text,
  p_user_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_record public.messages%rowtype;
  deleted_timestamp timestamptz := pg_catalog.now();
begin
  if p_kind is null or p_kind not in ('user', 'contact') then
    raise exception using
      errcode = '22023',
      message = 'Invalid message deletion actor';
  end if;

  select message.*
  into message_record
  from public.messages as message
  where message.id = p_message_id
  for update;

  if not found or message_record.deleted_at is not null then
    return false;
  end if;

  insert into public.message_deleted_contents (
    message_id,
    body,
    caption,
    transcript,
    location,
    media_path,
    source_media_id,
    saved_file_id,
    media_mime,
    media_file_name,
    media_size,
    media_duration_s,
    edited_body_history,
    deleted_at
  )
  values (
    message_record.id,
    message_record.body,
    message_record.caption,
    message_record.transcript,
    message_record.location,
    message_record.media_path,
    message_record.source_media_id,
    message_record.saved_file_id,
    message_record.media_mime,
    message_record.media_file_name,
    message_record.media_size,
    message_record.media_duration_s,
    coalesce(message_record.edited_body_history, '[]'::jsonb),
    deleted_timestamp
  )
  on conflict (message_id) do nothing;

  delete from public.message_reactions as reaction
  where reaction.message_id = p_message_id;

  update public.messages as message
  set
    body = null,
    caption = null,
    transcript = null,
    location = null,
    media_path = null,
    source_media_id = null,
    saved_file_id = null,
    media_file_name = null,
    media_size = null,
    media_duration_s = null,
    edited_body_history = '[]'::jsonb,
    deleted_at = deleted_timestamp,
    deleted_by_kind = p_kind,
    deleted_by_user_id = case
      when p_kind = 'user' then p_user_id
      else null
    end
  where message.id = p_message_id;

  update public.jobs as job
  set payload = pg_catalog.jsonb_build_object(
    'message_id',
    message_record.id
  )
  where job.type = 'message.edit'
    and job.payload ->> 'message_id' = message_record.id::text;

  return true;
end;
$$;

revoke all on function public.move_message_to_deleted(uuid, text, uuid)
from public, anon, authenticated;

create or replace function public.prevent_deleted_message_content_restore()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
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

revoke all on function public.prevent_deleted_message_content_restore()
from public, anon, authenticated;

create trigger messages_prevent_deleted_content_restore
before update on public.messages
for each row
when (old.deleted_at is not null)
execute function public.prevent_deleted_message_content_restore();

create or replace function public.delete_message_for_everyone(
  p_message_id uuid
)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_record public.messages%rowtype;
  deleted_message public.messages%rowtype;
begin
  select message.*
  into message_record
  from public.messages as message
  where message.id = p_message_id
  for update;

  if not found
    or not public.can_see_conversation(message_record.conversation_id)
  then
    raise exception using
      errcode = '42501',
      message = 'Conversation is not visible';
  end if;

  if message_record.deleted_at is not null then
    raise exception using
      errcode = '22023',
      message = 'Message is already deleted';
  end if;

  if message_record.direction <> 'out'
    or message_record.sender_kind not in ('user', 'ai', 'automation')
    or message_record.status not in ('sent', 'delivered', 'read')
    or message_record.provider_message_id is null
  then
    raise exception using
      errcode = '22023',
      message = 'Message is not eligible for deletion';
  end if;

  if message_record.created_at < pg_catalog.now() - interval '60 hours' then
    raise exception using
      errcode = '22023',
      message = 'Message is outside the 60-hour delete window';
  end if;

  if not (
    coalesce(
      message_record.sender_kind = 'user'
        and message_record.sender_user_id = auth.uid(),
      false
    )
    or public.has_permission('messages.manage_all')
  ) then
    raise exception using
      errcode = '42501',
      message = 'You cannot delete this message';
  end if;

  if not public.move_message_to_deleted(
    message_record.id,
    'user',
    auth.uid()
  ) then
    raise exception using
      errcode = '22023',
      message = 'Message is already deleted';
  end if;

  insert into public.audit_log (table_name, record_id, action, old, new)
  values (
    'messages',
    message_record.id::text,
    'delete_for_everyone',
    pg_catalog.jsonb_build_object(
      'conversation_id', message_record.conversation_id,
      'direction', message_record.direction,
      'sender_kind', message_record.sender_kind,
      'sender_user_id', message_record.sender_user_id,
      'type', message_record.type,
      'created_at', message_record.created_at,
      'status', message_record.status,
      'provider_message_id', message_record.provider_message_id
    ),
    pg_catalog.jsonb_build_object(
      'deleted_at', pg_catalog.now(),
      'deleted_by_kind', 'user',
      'deleted_by_user_id', auth.uid()
    )
  );

  perform public.enqueue_job(
    'message.revoke',
    pg_catalog.jsonb_build_object('message_id', message_record.id),
    pg_catalog.now(),
    pg_catalog.format(
      'message.revoke:%s:%s',
      message_record.id,
      pg_catalog.floor(
        pg_catalog.date_part('epoch', pg_catalog.now()) * 1000
      )::bigint
    )
  );

  select message.*
  into deleted_message
  from public.messages as message
  where message.id = message_record.id;

  return deleted_message;
end;
$$;

revoke all on function public.delete_message_for_everyone(uuid)
from public, anon;
grant execute on function public.delete_message_for_everyone(uuid)
to authenticated;

drop function if exists public.edit_outbound_message(uuid, text, text);

create function public.edit_outbound_message(
  p_message_id uuid,
  p_body text,
  p_caption text
)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_record public.messages%rowtype;
  edited_message public.messages%rowtype;
  changed_at timestamptz := pg_catalog.now();
  normalized_body text;
  normalized_caption text;
  job_payload jsonb;
begin
  select message.*
  into message_record
  from public.messages as message
  where message.id = p_message_id
  for update;

  if not found
    or not public.can_see_conversation(message_record.conversation_id)
  then
    raise exception using
      errcode = '42501',
      message = 'Conversation is not visible';
  end if;

  if message_record.deleted_at is not null then
    raise exception using
      errcode = '22023',
      message = 'Deleted messages cannot be edited';
  end if;

  if message_record.direction <> 'out'
    or message_record.sender_kind not in ('user', 'ai', 'automation')
    or message_record.status not in ('sent', 'delivered', 'read')
    or message_record.provider_message_id is null
  then
    raise exception using
      errcode = '22023',
      message = 'Message is not editable';
  end if;

  if message_record.created_at < changed_at - interval '15 minutes' then
    raise exception using
      errcode = '22023',
      message = 'Message edit window has expired';
  end if;

  if not (
    coalesce(
      message_record.sender_kind = 'user'
        and message_record.sender_user_id = auth.uid(),
      false
    )
    or public.has_permission('messages.manage_all')
  ) then
    raise exception using
      errcode = '42501',
      message = 'Only the message author can edit this message';
  end if;

  if message_record.type = 'text' then
    if p_caption is not null then
      raise exception using
        errcode = '22023',
        message = 'Message is not editable';
    end if;

    normalized_body := pg_catalog.regexp_replace(
      coalesce(p_body, ''),
      '^\s+|\s+$',
      '',
      'g'
    );

    if normalized_body = ''
      or pg_catalog.char_length(normalized_body) > 4096
    then
      raise exception using
        errcode = '22023',
        message = 'Edited body must contain 1 to 4096 characters';
    end if;

    if normalized_body is not distinct from message_record.body then
      raise exception using
        errcode = '22023',
        message = 'Edited body must differ from the current body';
    end if;

    job_payload := pg_catalog.jsonb_build_object(
      'message_id', message_record.id,
      'body', normalized_body
    );
  elsif message_record.type in ('image', 'video', 'document') then
    if p_body is not null then
      raise exception using
        errcode = '22023',
        message = 'Message is not editable';
    end if;

    if p_caption is null
      or pg_catalog.length(pg_catalog.btrim(p_caption)) < 1
      or pg_catalog.length(p_caption) > 1024
    then
      raise exception using
        errcode = '22023',
        message = 'Caption edits must contain 1 to 1024 changed characters';
    end if;

    if p_caption is not distinct from message_record.caption then
      raise exception using
        errcode = '22023',
        message = 'Caption edits must change the current caption';
    end if;

    normalized_caption := p_caption;
    job_payload := pg_catalog.jsonb_build_object(
      'message_id', message_record.id,
      'caption', normalized_caption,
      'type', message_record.type
    );
  else
    raise exception using
      errcode = '22023',
      message = 'Message is not editable';
  end if;

  update public.messages as message
  set
    body = case
      when message_record.type = 'text' then normalized_body
      else message.body
    end,
    caption = case
      when message_record.type in ('image', 'video', 'document')
        then normalized_caption
      else message.caption
    end,
    error = case
      when message.error = 'edit_failed' then null
      else message.error
    end,
    edited_at = changed_at,
    edited_body_history = coalesce(message.edited_body_history, '[]'::jsonb)
      || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'body', message_record.body,
          'caption', message_record.caption,
          'new_body', normalized_body,
          'new_caption', normalized_caption,
          'edited_at', changed_at,
          'source', 'crm'
        )
      )
  where message.id = message_record.id
  returning message.* into edited_message;

  perform public.enqueue_job(
    'message.edit',
    job_payload,
    changed_at,
    pg_catalog.format(
      'message.edit:%s:%s',
      message_record.id,
      pg_catalog.floor(pg_catalog.date_part('epoch', changed_at) * 1000)::bigint
    )
  );

  return edited_message;
end;
$$;

create or replace function public.edit_outbound_message(
  p_message_id uuid,
  p_body text
)
returns public.messages
language sql
security definer
set search_path = ''
as $$
  select public.edit_outbound_message(p_message_id, p_body, null)
$$;

revoke all on function public.edit_outbound_message(uuid, text)
from public, anon;
grant execute on function public.edit_outbound_message(uuid, text)
to authenticated;

revoke all on function public.edit_outbound_message(uuid, text, text)
from public, anon;
grant execute on function public.edit_outbound_message(uuid, text, text)
to authenticated;

create or replace function public.apply_whatsapp_message_revoke(
  p_channel_id uuid,
  p_provider_message_id text,
  p_chat_jid text,
  p_phone_e164 text,
  p_from_me boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_record public.messages%rowtype;
begin
  select message.*
  into message_record
  from public.messages as message
  join public.conversations as conversation
    on conversation.id = message.conversation_id
  join public.contacts as contact
    on contact.id = conversation.contact_id
  where message.channel_id = p_channel_id
    and message.provider_message_id = p_provider_message_id
    and message.direction = case
      when p_from_me then 'out'::public.message_direction
      else 'in'::public.message_direction
    end
    and (
      contact.wa_jid = p_chat_jid
      or (
        p_phone_e164 is not null
        and contact.phone_e164 = p_phone_e164
      )
    )
  for update of message;

  if not found or message_record.deleted_at is not null then
    return false;
  end if;

  if not public.move_message_to_deleted(
    message_record.id,
    case when p_from_me then 'user' else 'contact' end,
    null
  ) then
    return false;
  end if;

  insert into public.audit_log (table_name, record_id, action, old, new)
  values (
    'messages',
    message_record.id::text,
    'delete_for_everyone',
    pg_catalog.jsonb_build_object(
      'conversation_id', message_record.conversation_id,
      'direction', message_record.direction,
      'sender_kind', message_record.sender_kind,
      'type', message_record.type,
      'provider_message_id', message_record.provider_message_id
    ),
    pg_catalog.jsonb_build_object(
      'deleted_at', pg_catalog.now(),
      'deleted_by_kind', case when p_from_me then 'user' else 'contact' end
    )
  );

  return true;
end;
$$;

revoke all on function public.apply_whatsapp_message_revoke(
  uuid, text, text, text, boolean
) from public, anon, authenticated;
grant execute on function public.apply_whatsapp_message_revoke(
  uuid, text, text, text, boolean
) to service_role;

create or replace function public.prepare_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_channel_id uuid;
  source_media_mime text;
  source_media_kind public.media_kind;
  saved_file_kind public.saved_file_kind;
  saved_file_mime text;
  saved_file_size bigint;
  saved_file_name text;
  saved_file_location jsonb;
begin
  select conversation.channel_id
  into conversation_channel_id
  from public.conversations as conversation
  where conversation.id = new.conversation_id;

  if not found
    or (
      auth.uid() is not null
      and not public.can_see_conversation(new.conversation_id)
    )
  then
    raise exception using
      errcode = '23503',
      message = 'Conversation does not exist';
  end if;

  if auth.uid() is not null
    and new.media_path is not null
    and exists (
      select 1
      from public.message_deleted_contents as deleted_content
      where deleted_content.media_path = new.media_path
    )
    and not exists (
      select 1
      from public.messages as live_message
      where live_message.media_path = new.media_path
        and live_message.deleted_at is null
        and public.can_see_conversation(live_message.conversation_id)
    )
  then
    raise exception using
      errcode = '42501',
      message = 'Deleted message media cannot be reused';
  end if;

  if new.saved_file_id is not null then
    if new.media_path is not null
      or new.source_media_id is not null
      or new.direction <> 'out'
    then
      raise exception using
        errcode = '42501',
        message = 'Saved files must be outbound and cannot include another media source';
    end if;

    select
      saved_file.kind,
      saved_file.mime,
      saved_file.size_bytes,
      saved_file.file_name,
      saved_file.location
    into
      saved_file_kind,
      saved_file_mime,
      saved_file_size,
      saved_file_name,
      saved_file_location
    from public.saved_files as saved_file
    where saved_file.id = new.saved_file_id;

    if not found then
      raise exception using
        errcode = '23503',
        message = 'Saved file does not exist';
    end if;

    if saved_file_kind = 'file' then
      new.media_mime := saved_file_mime;
      new.media_size := saved_file_size;
      new.media_file_name := saved_file_name;
      new.media_status := 'ready';
      new.type := case
        when saved_file_mime like 'video/%' then 'video'::public.message_type
        when saved_file_mime like 'image/%' then 'image'::public.message_type
        else 'document'::public.message_type
      end;
    else
      new.type := 'location';
      new.location := saved_file_location;
      new.media_status := 'none';
    end if;
  end if;

  if new.source_media_id is not null then
    if new.media_path is not null then
      raise exception using
        errcode = '42501',
        message = 'Gallery media cannot include a chat media path';
    end if;

    if new.direction <> 'out' then
      raise exception using
        errcode = '42501',
        message = 'Gallery media messages must be outbound';
    end if;

    select media.mime, media.kind
    into source_media_mime, source_media_kind
    from public.product_media as media
    where media.id = new.source_media_id;

    if not found then
      raise exception using
        errcode = '23503',
        message = 'Source media does not exist';
    end if;

    new.media_mime := source_media_mime;
    new.type := case
      when source_media_kind = 'video' then 'video'::public.message_type
      else 'image'::public.message_type
    end;
    new.media_status := 'ready';
  end if;

  if auth.uid() is not null
    and new.media_path is not null
    and pg_catalog.split_part(new.media_path, '/', 1)
      <> new.conversation_id::text
    and pg_catalog.current_setting('app.message_forward', true)
      is distinct from 'on'
  then
    raise exception using
      errcode = '42501',
      message = 'Authenticated media paths must belong to their conversation';
  end if;

  if new.channel_id is not null
    and new.channel_id is distinct from conversation_channel_id
  then
    raise exception using
      errcode = '23514',
      message = 'Message channel must match conversation channel';
  end if;

  new.channel_id := conversation_channel_id;
  if new.direction = 'in' or new.imported then
    new.created_at := coalesce(
      new.wa_timestamp,
      new.created_at,
      pg_catalog.now()
    );
  else
    new.created_at := coalesce(new.created_at, pg_catalog.now());
  end if;
  new.updated_at := pg_catalog.now();

  return new;
end;
$$;

create or replace function private.can_delete_unreferenced_message_media_path(
  p_name text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from storage.objects as storage_object
    where storage_object.bucket_id = 'media'
      and storage_object.name = p_name
      and storage_object.owner_id = auth.uid()::text
  )
  and public.can_see_message_media_folder(p_name)
  and not public.is_message_media_path_referenced(p_name);
$$;

revoke all on function private.can_delete_unreferenced_message_media_path(text)
from public, anon, authenticated;
grant execute on function private.can_delete_unreferenced_message_media_path(text)
to authenticated;

create or replace function private.can_update_own_retryable_media_path(
  p_name text,
  p_owner_id text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_owner_id = auth.uid()::text
    and case
      when (storage.foldername(p_name))[1]
        ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.can_see_conversation(
          ((storage.foldername(p_name))[1])::uuid
        )
      else false
    end
    and not exists (
      select 1
      from public.messages as message
      where message.media_path = p_name
        and (
          message.direction is distinct from 'out'
          or message.sender_kind is distinct from 'user'
          or message.status is distinct from 'failed'
        )
    )
    and not exists (
      select 1
      from public.message_deleted_contents as deleted_content
      where deleted_content.media_path = p_name
    );
$$;

revoke all on function private.can_update_own_retryable_media_path(text, text)
from public, anon, authenticated;
grant execute on function private.can_update_own_retryable_media_path(text, text)
to authenticated;

drop policy if exists media_update_own_retryable on storage.objects;

create policy media_update_own_retryable
on storage.objects
for update
to authenticated
using (
  bucket_id = 'media'
  and private.can_update_own_retryable_media_path(name, owner_id)
)
with check (
  bucket_id = 'media'
  and private.can_update_own_retryable_media_path(name, owner_id)
);

drop policy if exists media_select_authenticated on storage.objects;

create policy media_select_authenticated
on storage.objects
for select
to authenticated
using (bucket_id = 'media' and public.can_read_message_media_path(name));

drop policy if exists media_delete_own_unreferenced on storage.objects;

create policy media_delete_own_unreferenced
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'media'
  and private.can_delete_unreferenced_message_media_path(name)
);

create or replace function public.forward_message(
  p_message_id uuid,
  p_conversation_id uuid
)
returns public.messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_message public.messages%rowtype;
  target_contact public.contacts%rowtype;
  forwarded_message public.messages%rowtype;
begin
  if not public.can_see_conversation(p_conversation_id) then
    raise exception using
      errcode = '42501',
      message = 'Target conversation is not visible';
  end if;

  select message.*
  into source_message
  from public.messages as message
  where message.id = p_message_id
  for share;

  if not found
    or not public.can_see_conversation(source_message.conversation_id)
  then
    raise exception using
      errcode = '42501',
      message = 'Source conversation is not visible';
  end if;

  if source_message.deleted_at is not null then
    raise exception using
      errcode = '22023',
      message = 'Deleted messages cannot be forwarded';
  end if;

  if source_message.type not in (
    'text',
    'image',
    'video',
    'audio',
    'document',
    'location'
  ) then
    raise exception using
      errcode = '22023',
      message = 'This message type cannot be forwarded';
  end if;

  if source_message.type in ('image', 'video', 'audio', 'document')
    and (
      source_message.media_path is null
      or source_message.media_status is distinct from 'ready'
    )
  then
    raise exception using
      errcode = '22023',
      message = 'Media must be ready before forwarding';
  end if;

  select contact.*
  into target_contact
  from public.conversations as conversation
  join public.contacts as contact
    on contact.id = conversation.contact_id
  where conversation.id = p_conversation_id
  for share of contact;

  if not found or target_contact.anonymized_at is not null then
    raise exception using
      errcode = '22023',
      message = 'Target contact cannot receive messages';
  end if;

  if target_contact.opt_out then
    raise exception using
      errcode = '22023',
      message = 'Target contact has opted out';
  end if;

  perform pg_catalog.set_config('app.message_forward', 'on', true);

  insert into public.messages (
    conversation_id,
    direction,
    sender_kind,
    sender_user_id,
    type,
    body,
    caption,
    location,
    media_path,
    media_mime,
    media_file_name,
    media_size,
    media_status,
    status
  )
  values (
    p_conversation_id,
    'out',
    'user',
    auth.uid(),
    source_message.type,
    source_message.body,
    source_message.caption,
    case
      when source_message.location is null then null
      else pg_catalog.jsonb_strip_nulls(
        pg_catalog.jsonb_build_object(
          'latitude',
          coalesce(
            source_message.location -> 'latitude',
            source_message.location -> 'lat'
          ),
          'longitude',
          coalesce(
            source_message.location -> 'longitude',
            source_message.location -> 'lng'
          ),
          'name',
          source_message.location -> 'name',
          'address',
          source_message.location -> 'address'
        )
      )
    end,
    source_message.media_path,
    source_message.media_mime,
    source_message.media_file_name,
    source_message.media_size,
    case
      when source_message.type in ('image', 'video', 'audio', 'document')
        then 'ready'
      else source_message.media_status
    end,
    'queued'
  )
  returning * into forwarded_message;

  perform pg_catalog.set_config('app.message_forward', 'off', true);

  if forwarded_message.id is null then
    raise exception using
      errcode = '22023',
      message = 'Target contact cannot receive messages';
  end if;

  return forwarded_message;
end;
$$;

revoke all on function public.forward_message(uuid, uuid)
from public, anon;
grant execute on function public.forward_message(uuid, uuid)
to authenticated;

create table public.message_reactions (
  message_id uuid not null
    references public.messages (id) on delete cascade,
  actor_kind text not null
    check (actor_kind in ('contact', 'store')),
  emoji text not null,
  reacted_by_user_id uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (message_id, actor_kind)
);

alter table public.message_reactions enable row level security;

revoke all on table public.message_reactions
from public, anon, authenticated;
grant select on table public.message_reactions to authenticated;
grant all on table public.message_reactions to service_role;

create policy message_reactions_select_visible
on public.message_reactions
for select
to authenticated
using (
  exists (
    select 1
    from public.messages as message
    where message.id = message_reactions.message_id
      and public.can_see_conversation(message.conversation_id)
  )
);

create or replace function public.record_message_reaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  reaction_actor_kind text;
begin
  if new.type <> 'reaction' or new.quoted_message_id is null then
    return new;
  end if;

  reaction_actor_kind := case
    when new.direction = 'in' then 'contact'
    else 'store'
  end;

  if coalesce(new.body, '') = '' then
    delete from public.message_reactions as reaction
    where reaction.message_id = new.quoted_message_id
      and reaction.actor_kind = reaction_actor_kind;

    return new;
  end if;

  insert into public.message_reactions as existing_reaction (
    message_id,
    actor_kind,
    emoji,
    reacted_by_user_id,
    updated_at
  )
  select
    target.id,
    reaction_actor_kind,
    new.body,
    case
      when reaction_actor_kind = 'store' then new.sender_user_id
      else null
    end,
    coalesce(new.wa_timestamp, new.created_at, pg_catalog.now())
  from public.messages as target
  where target.id = new.quoted_message_id
    and target.deleted_at is null
    and target.type <> 'reaction'
    and target.sender_kind <> 'system'
  on conflict (message_id, actor_kind) do update
  set
    emoji = excluded.emoji,
    reacted_by_user_id = coalesce(
      excluded.reacted_by_user_id,
      existing_reaction.reacted_by_user_id
    ),
    updated_at = excluded.updated_at;

  return new;
end;
$$;

revoke all on function public.record_message_reaction()
from public, anon, authenticated;

create trigger messages_record_reaction
after insert on public.messages
for each row
when (new.type = 'reaction')
execute function public.record_message_reaction();

insert into public.message_reactions (
  message_id,
  actor_kind,
  emoji,
  reacted_by_user_id,
  updated_at
)
select
  latest.quoted_message_id,
  case
    when latest.direction = 'in' then 'contact'
    else 'store'
  end,
  latest.body,
  case
    when latest.direction = 'out' then latest.sender_user_id
    else null
  end,
  coalesce(latest.wa_timestamp, latest.created_at)
from (
  select distinct on (reaction.quoted_message_id, reaction.direction)
    reaction.quoted_message_id,
    reaction.direction,
    reaction.body,
    reaction.sender_user_id,
    reaction.wa_timestamp,
    reaction.created_at,
    reaction.seq
  from public.messages as reaction
  where reaction.type = 'reaction'
    and reaction.quoted_message_id is not null
  order by
    reaction.quoted_message_id,
    reaction.direction,
    reaction.created_at desc,
    reaction.seq desc
) as latest
join public.messages as target
  on target.id = latest.quoted_message_id
where nullif(latest.body, '') is not null
  and target.deleted_at is null
  and target.type <> 'reaction'
  and target.sender_kind <> 'system'
on conflict (message_id, actor_kind) do update
set
  emoji = excluded.emoji,
  reacted_by_user_id = excluded.reacted_by_user_id,
  updated_at = excluded.updated_at;

create or replace function public.react_to_message(
  p_message_id uuid,
  p_emoji text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  message_record public.messages%rowtype;
  current_emoji text;
  changed_at timestamptz := pg_catalog.now();
begin
  if p_emoji is null or p_emoji not in (
    '',
    '👍',
    '❤️',
    '😂',
    '😮',
    '😢',
    '🙏'
  ) then
    raise exception using
      errcode = '22023',
      message = 'Unsupported reaction';
  end if;

  select message.*
  into message_record
  from public.messages as message
  where message.id = p_message_id
  for update;

  if not found
    or not public.can_see_conversation(message_record.conversation_id)
  then
    raise exception using
      errcode = '42501',
      message = 'Conversation is not visible';
  end if;

  if message_record.deleted_at is not null
    or message_record.type = 'reaction'
    or message_record.sender_kind = 'system'
    or message_record.provider_message_id is null
  then
    raise exception using
      errcode = '22023',
      message = 'Message cannot be reacted to';
  end if;

  select reaction.emoji
  into current_emoji
  from public.message_reactions as reaction
  where reaction.message_id = p_message_id
    and reaction.actor_kind = 'store';

  if p_emoji = '' then
    if current_emoji is null then
      return;
    end if;

    delete from public.message_reactions as reaction
    where reaction.message_id = p_message_id
      and reaction.actor_kind = 'store';
  else
    if current_emoji = p_emoji then
      return;
    end if;

    insert into public.message_reactions (
      message_id,
      actor_kind,
      emoji,
      reacted_by_user_id,
      updated_at
    )
    values (
      p_message_id,
      'store',
      p_emoji,
      auth.uid(),
      changed_at
    )
    on conflict (message_id, actor_kind) do update
    set
      emoji = excluded.emoji,
      reacted_by_user_id = excluded.reacted_by_user_id,
      updated_at = excluded.updated_at;
  end if;

  perform public.enqueue_job(
    'message.react',
    pg_catalog.jsonb_build_object(
      'message_id', p_message_id,
      'emoji', p_emoji
    ),
    changed_at,
    pg_catalog.format(
      'message.react:%s:%s:%s',
      p_message_id,
      coalesce(p_emoji, ''),
      pg_catalog.floor(pg_catalog.date_part('epoch', changed_at) * 1000)::bigint
    )
  );
end;
$$;

revoke all on function public.react_to_message(uuid, text)
from public, anon;
grant execute on function public.react_to_message(uuid, text)
to authenticated;

create or replace function public.record_message_status_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  response_ts timestamptz := coalesce(new.wa_timestamp, pg_catalog.now());
begin
  if new.type = 'reaction' then
    return new;
  end if;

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

drop trigger messages_record_insert on public.messages;

create trigger messages_record_insert
after insert on public.messages
for each row
when (new.sender_kind <> 'system' and new.type <> 'reaction')
execute function public.record_message_insert();

drop trigger messages_record_conversation_takeover on public.messages;

create trigger messages_record_conversation_takeover
after insert on public.messages
for each row
when (
  new.direction = 'out'
  and new.sender_kind = 'user'
  and new.type <> 'reaction'
  and not new.imported
)
execute function public.record_conversation_takeover();

create or replace function public.clear_handoff_alert_on_user_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.type = 'reaction' then
    return new;
  end if;

  if new.sender_kind = 'user'::public.sender_kind then
    update public.contacts as contact
    set handoff_alert_at = null
    from public.conversations as conversation
    where conversation.id = new.conversation_id
      and contact.id = conversation.contact_id
      and contact.handoff_alert_at is not null;
  end if;

  return new;
end;
$$;

with reaction_conversations as (
  select distinct message.conversation_id
  from public.messages as message
  where message.type = 'reaction'
)
update public.conversations as conversation
set
  last_message_preview = case
    when latest_message.id is null then null
    when latest_message.deleted_at is not null then 'Mensagem apagada'
    else pg_catalog.left(
      coalesce(
        nullif(latest_message.body, ''),
        nullif(latest_message.caption, ''),
        case latest_message.type
          when 'image' then '📷 Foto'
          when 'video' then '🎥 Vídeo'
          when 'audio' then '🎤 Áudio'
          when 'document' then '📄 Documento'
          when 'location' then '📍 Localização'
          when 'sticker' then 'Figurinha'
          when 'unsupported' then 'Mensagem não suportada'
          else null
        end
      ),
      140
    )
  end,
  last_message_direction = latest_message.direction
from reaction_conversations as affected
left join lateral (
  select message.*
  from public.messages as message
  where message.conversation_id = affected.conversation_id
    and message.sender_kind <> 'system'
    and message.type <> 'reaction'
  order by message.created_at desc, message.seq desc
  limit 1
) as latest_message on true
where conversation.id = affected.conversation_id;

do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
  )
  and not exists (
    select 1
    from pg_catalog.pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'message_reactions'
  ) then
    execute
      'alter publication supabase_realtime add table public.message_reactions';
  end if;
end;
$$;
