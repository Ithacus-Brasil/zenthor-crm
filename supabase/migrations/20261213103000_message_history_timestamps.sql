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

update public.messages
set created_at = wa_timestamp
where wa_timestamp is not null
  and (imported or direction = 'in')
  and created_at <> wa_timestamp;
