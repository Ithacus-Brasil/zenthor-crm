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

  if auth.uid() is not null and new.media_path is not null
    and pg_catalog.split_part(new.media_path, '/', 1)
      <> new.conversation_id::text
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

grant insert (source_media_id) on table public.messages to authenticated;
