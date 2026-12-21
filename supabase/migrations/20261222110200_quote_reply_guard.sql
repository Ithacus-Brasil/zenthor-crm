create or replace function public.validate_message_quote_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.quoted_message_id is not null
    and not exists (
      select 1
      from public.messages as quoted
      where quoted.id = new.quoted_message_id
        and quoted.conversation_id = new.conversation_id
    )
  then
    raise exception using
      errcode = '22023',
      message = 'Quoted message must belong to the same conversation';
  end if;

  return new;
end;
$$;

revoke all on function public.validate_message_quote_conversation()
from public, anon, authenticated;

create trigger messages_quote_conversation_guard
before insert on public.messages
for each row
execute function public.validate_message_quote_conversation();
