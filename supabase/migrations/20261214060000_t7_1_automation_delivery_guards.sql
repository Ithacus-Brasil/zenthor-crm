create or replace function public.mark_scheduled_automation_message_failed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status is distinct from new.status
    and new.status = 'failed'::public.message_status
  then
    update public.scheduled_messages
    set status = 'failed'::public.scheduled_message_status,
        skip_reason = 'send_failed'
    where message_id = new.id
      and status = 'sent'::public.scheduled_message_status;
  end if;

  return new;
end;
$$;

revoke all on function public.mark_scheduled_automation_message_failed()
from public, anon, authenticated;

create trigger messages_mark_scheduled_automation_failed
after update of status on public.messages
for each row
when (
  old.status is distinct from new.status
  and new.status = 'failed'::public.message_status
)
execute function public.mark_scheduled_automation_message_failed();
