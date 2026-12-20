create or replace function public.plan_visit_confirmations(
  p_starts_at timestamptz,
  p_planned_at timestamptz,
  p_send_m6 boolean
)
returns table (
  code public.automation_code,
  scheduled_for timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  store_timezone text;
  visit_local_date date;
  planned_local_date date;
  m5_at time;
  message_scheduled_for timestamptz;
begin
  if p_starts_at is null or p_planned_at is null then
    return;
  end if;

  select settings.timezone
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;

  if store_timezone is null then
    return;
  end if;

  select (message.timing ->> 'at')::time
  into m5_at
  from public.automation_messages as message
  where message.code = 'M5'::public.automation_code
    and message.enabled;

  visit_local_date := (p_starts_at at time zone store_timezone)::date;
  planned_local_date := (p_planned_at at time zone store_timezone)::date;

  if m5_at is not null and visit_local_date > planned_local_date then
    message_scheduled_for :=
      (visit_local_date::timestamp + m5_at) at time zone store_timezone;

    if message_scheduled_for < p_starts_at then
      code := 'M5'::public.automation_code;
      scheduled_for := message_scheduled_for;
      return next;
    end if;
  end if;
end;
$$;

revoke all on function public.plan_visit_confirmations(
  timestamptz,
  timestamptz,
  boolean
)
from public, anon, authenticated;

update public.scheduled_messages
set status = 'cancelled'::public.scheduled_message_status,
    skip_reason = 'm6_removed'
where code = 'M6'::public.automation_code
  and status = 'scheduled'::public.scheduled_message_status;

update public.messages as message
set status = 'failed'::public.message_status,
    error = 'm6_removed',
    next_attempt_at = null,
    updated_at = pg_catalog.now()
from public.scheduled_messages as scheduled
where scheduled.message_id = message.id
  and scheduled.code = 'M6'::public.automation_code
  and message.status = 'queued'::public.message_status
  and message.direction = 'out'::public.message_direction
  and message.sender_kind = 'automation'::public.sender_kind;

update public.visits
set send_reminder_m6 = false
where send_reminder_m6;

comment on column public.visits.send_reminder_m6 is
  'Deprecated: M6 removed 2026-12-19; always false.';

create or replace function private.force_visit_m6_off()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.send_reminder_m6 := false;
  return new;
end;
$$;

revoke all on function private.force_visit_m6_off()
from public, anon, authenticated;

create trigger visits_force_m6_off
before insert or update of send_reminder_m6 on public.visits
for each row
execute function private.force_visit_m6_off();

alter function public.update_automation_message(
  public.automation_code,
  boolean,
  text,
  jsonb
) set schema private;

alter function private.update_automation_message(
  public.automation_code,
  boolean,
  text,
  jsonb
) rename to update_automation_message_before_m6_removal;

revoke all on function private.update_automation_message_before_m6_removal(
  public.automation_code,
  boolean,
  text,
  jsonb
) from public, anon, authenticated;

create or replace function public.update_automation_message(
  p_code public.automation_code,
  p_enabled boolean,
  p_template text,
  p_timing jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_code = 'M6'::public.automation_code then
    raise exception using
      errcode = '22023',
      message = 'M6 automation has been removed';
  end if;

  perform private.update_automation_message_before_m6_removal(
    p_code,
    p_enabled,
    p_template,
    p_timing
  );
end;
$$;

revoke all on function public.update_automation_message(
  public.automation_code,
  boolean,
  text,
  jsonb
) from public, anon, authenticated;

grant execute on function public.update_automation_message(
  public.automation_code,
  boolean,
  text,
  jsonb
) to authenticated;

delete from public.automation_messages
where code = 'M6'::public.automation_code;
