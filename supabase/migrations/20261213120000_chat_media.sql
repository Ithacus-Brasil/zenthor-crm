create or replace function public.prepare_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_channel_id uuid;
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

  if auth.uid() is not null then
    if new.media_path is not null
      and pg_catalog.split_part(new.media_path, '/', 1)
        <> new.conversation_id::text
    then
      raise exception using
        errcode = '42501',
        message = 'Authenticated media paths must belong to their conversation';
    end if;

    if new.source_media_id is not null then
      raise exception using
        errcode = '42501',
        message = 'Authenticated users cannot set source_media_id';
    end if;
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

grant insert (media_status) on table public.messages to authenticated;
revoke insert (source_media_id) on table public.messages from authenticated;

create or replace function public.claim_outbound_messages(
  p_channel_id uuid,
  p_limit integer
)
returns setof public.messages
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidates as (
    select message.id
    from public.messages as message
    where message.channel_id = p_channel_id
      and message.direction = 'out'
      and message.status = 'queued'
      and (
        message.next_attempt_at is null
        or message.next_attempt_at <= pg_catalog.now()
      )
      and not exists (
        select 1
        from public.messages as earlier
        where earlier.conversation_id = message.conversation_id
          and earlier.direction = 'out'
          and earlier.status in ('queued', 'sending')
          and (earlier.created_at, earlier.seq)
            < (message.created_at, message.seq)
      )
    order by message.created_at, message.seq
    limit case when p_limit > 0 then p_limit else 0 end
    for update of message skip locked
  )
  update public.messages as message
  set
    status = 'sending',
    attempts = message.attempts + 1,
    provider_message_id = coalesce(
      message.provider_message_id,
      '3EB0' || pg_catalog.upper(
        pg_catalog.left(
          pg_catalog.encode(
            extensions.digest(message.id::text, 'sha256'),
            'hex'
          ),
          20
        )
      )
    ),
    error = null,
    next_attempt_at = null,
    updated_at = pg_catalog.now()
  from candidates
  where message.id = candidates.id
  returning message.*;
end;
$$;
