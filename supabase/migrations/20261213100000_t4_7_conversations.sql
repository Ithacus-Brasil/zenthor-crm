alter table public.conversations
  add column contact_typing_at timestamptz;

revoke update (contact_typing_at)
on table public.conversations
from authenticated;

create or replace function public.retry_outbound_message(
  p_message_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_message public.messages%rowtype;
begin
  select message.*
  into target_message
  from public.messages as message
  where message.id = p_message_id
  for update;

  if not found then
    raise exception using
      errcode = '42501',
      message = 'Not authorized to retry this message';
  end if;

  if not public.can_see_conversation(target_message.conversation_id)
    or target_message.direction <> 'out'
    or target_message.sender_kind <> 'user'
    or target_message.status <> 'failed'
  then
    raise exception using
      errcode = '42501',
      message = 'Not authorized to retry this message';
  end if;

  update public.messages
  set
    status = 'queued',
    attempts = 0,
    error = null,
    next_attempt_at = pg_catalog.now()
  where id = p_message_id;
end;
$$;

revoke all on function public.retry_outbound_message(uuid)
from public, anon, authenticated;
grant execute on function public.retry_outbound_message(uuid)
to authenticated;
