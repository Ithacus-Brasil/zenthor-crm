update public.automation_messages
set template = replace(
  replace(
    replace(template, '{nome}', '{name}'),
    '{hora}',
    '{time}'
  ),
  '{loja}',
  '{store_name}'
)
where code in (
  'M5'::public.automation_code,
  'M6'::public.automation_code
);

revoke update (enabled, template, timing, updated_by)
on public.automation_messages
from authenticated;

create trigger automation_messages_audit_row_change
after insert or update or delete on public.automation_messages
for each row
execute function public.audit_row_change();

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
declare
  message_record public.automation_messages%rowtype;
  target_contact_id uuid;
  target_visit_id uuid;
  visit_record public.visits%rowtype;
  scheduled_record public.scheduled_messages%rowtype;
  planned_at timestamptz := pg_catalog.now();
  store_timezone text;
  new_scheduled_for timestamptz;
  cancel_replanned boolean;
  timing_changed boolean;
begin
  if not public.has_permission('templates.edit') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to edit automation messages';
  end if;

  if p_code is null
    or p_code not in (
      'M5'::public.automation_code,
      'M6'::public.automation_code
    )
  then
    raise exception using
      errcode = '22023',
      message = 'Only M5 and M6 can be updated';
  end if;

  if p_enabled is null
    or p_template is null
    or pg_catalog.char_length(p_template) not between 1 and 1000
    or pg_catalog.btrim(p_template) = ''
    or pg_catalog.regexp_replace(
      p_template,
      '\{(name|model|store_name|time)\}|[[:space:]]',
      '',
      'g'
    ) = ''
  then
    raise exception using
      errcode = '22023',
      message = 'Invalid automation template';
  end if;

  if pg_catalog.regexp_replace(
    p_template,
    '\{(name|model|store_name|time)\}',
    '',
    'g'
  ) ~ '[{}]'
  then
    raise exception using
      errcode = '22023',
      message = 'Unknown automation template variable';
  end if;

  if p_code = 'M5'::public.automation_code then
    if pg_catalog.jsonb_typeof(p_timing) is distinct from 'object' then
      raise exception using
        errcode = '22023',
        message = 'Invalid M5 timing';
    end if;

    if p_timing - 'at' <> '{}'::jsonb
      or p_timing ->> 'at' is null
      or p_timing ->> 'at'
        !~ '^((0[6-9]|1[01]):(00|30)|12:00)$'
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid M5 timing';
      end if;
  else
    if pg_catalog.jsonb_typeof(p_timing) is distinct from 'object' then
      raise exception using
        errcode = '22023',
        message = 'Invalid M6 timing';
    end if;

    if p_timing - 'minutes_before' <> '{}'::jsonb
      or pg_catalog.jsonb_typeof(p_timing -> 'minutes_before')
        is distinct from 'number'
      or p_timing ->> 'minutes_before'
        not in ('15', '30', '45', '60', '90', '120')
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid M6 timing';
    end if;
  end if;

  select message.*
  into message_record
  from public.automation_messages as message
  where message.code = p_code
  for update;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'Automation message not found';
  end if;

  timing_changed := message_record.timing is distinct from p_timing;

  update public.automation_messages
  set enabled = p_enabled,
      template = p_template,
      timing = p_timing,
      updated_by = auth.uid()
  where code = p_code;

  if not timing_changed then
    return;
  end if;

  select settings.timezone
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;

  if store_timezone is null then
    raise exception using
      errcode = '22023',
      message = 'Store timezone is required';
  end if;

  for target_contact_id, target_visit_id in
    select scheduled.contact_id, scheduled.visit_id
    from public.scheduled_messages as scheduled
    join public.visits as visit
      on visit.id = scheduled.visit_id
    where scheduled.code = p_code
      and scheduled.status = 'scheduled'::public.scheduled_message_status
      and visit.status = 'scheduled'::public.visit_status
      and visit.starts_at > planned_at
    order by scheduled.contact_id, scheduled.visit_id, scheduled.id
  loop
    perform 1
    from public.contacts as contact
    where contact.id = target_contact_id
    for update;

    if not found then
      continue;
    end if;

    select visit.*
    into visit_record
    from public.visits as visit
    where visit.id = target_visit_id
      and visit.contact_id = target_contact_id
      and visit.status = 'scheduled'::public.visit_status
      and visit.starts_at > planned_at
    for share;

    if not found then
      continue;
    end if;

    select scheduled.*
    into scheduled_record
    from public.scheduled_messages as scheduled
    where scheduled.contact_id = target_contact_id
      and scheduled.visit_id = target_visit_id
      and scheduled.code = p_code
      and scheduled.status = 'scheduled'::public.scheduled_message_status
    for update;

    if not found then
      continue;
    end if;

    if p_code = 'M5'::public.automation_code then
      new_scheduled_for :=
        (
          (visit_record.starts_at at time zone store_timezone)::date
          + (p_timing ->> 'at')::time
        ) at time zone store_timezone;
      cancel_replanned :=
        new_scheduled_for <= planned_at
        or new_scheduled_for >= visit_record.starts_at;
    else
      new_scheduled_for :=
        visit_record.starts_at
        - pg_catalog.make_interval(
          mins => (p_timing ->> 'minutes_before')::integer
        );
      cancel_replanned :=
        new_scheduled_for <= planned_at
        or visit_record.starts_at - visit_record.created_at
          < interval '2 hours';
    end if;

    if cancel_replanned then
      update public.scheduled_messages
      set status = 'cancelled'::public.scheduled_message_status,
          skip_reason = 'replanned'
      where id = scheduled_record.id;
    else
      update public.scheduled_messages
      set scheduled_for = new_scheduled_for,
          skip_reason = null
      where id = scheduled_record.id;
    end if;
  end loop;
end;
$$;

revoke all on function public.update_automation_message(
  public.automation_code,
  boolean,
  text,
  jsonb
)
from public, anon, authenticated;

grant execute on function public.update_automation_message(
  public.automation_code,
  boolean,
  text,
  jsonb
)
to authenticated;
