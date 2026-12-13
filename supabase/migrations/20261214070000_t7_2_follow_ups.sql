alter type public.activity_type add value if not exists 'cadence_started';
alter type public.activity_type add value if not exists 'cadence_stopped';
alter type public.activity_type add value if not exists 'auto_lost';

insert into public.automation_messages (
  code,
  name_pt,
  enabled,
  template,
  timing,
  send_mode
)
values
  (
    'M7',
    'Pós-visita',
    true,
    'Oi, {name}! Obrigado pela visita ontem na {store_name}. Ficou alguma dúvida sobre a {model}? Posso te ajudar com mais alguma informação.',
    '{"days_after":1,"at":"10:00"}'::jsonb,
    'assisted'
  ),
  (
    'M8',
    'Não compareceu',
    true,
    'Oi, {name}! Sentimos sua falta hoje na {store_name}. Quer remarcar a visita? É só me dizer o melhor dia e horário.',
    '{}'::jsonb,
    'assisted'
  ),
  (
    'M9',
    'Follow-up de negociação',
    true,
    'Oi, {name}! Passando para saber se ficou alguma dúvida sobre a {model}. Se quiser, separo uma para você testar na loja. A gente atende de segunda a sábado.',
    '{"days":[1,3,7]}'::jsonb,
    'assisted'
  )
on conflict (code) do nothing;

create type public.cadence_run_status as enum (
  'active',
  'stopped',
  'completed',
  'lost'
);

create table public.cadence_runs (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null
    references public.contacts (id) on delete cascade,
  anchor_at timestamptz not null,
  status public.cadence_run_status not null default 'active',
  stop_reason text,
  last_step smallint not null default 0,
  last_step_at timestamptz,
  total_steps smallint not null,
  lost_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create unique index cadence_runs_one_active_per_contact_idx
on public.cadence_runs (contact_id)
where status = 'active'::public.cadence_run_status;

create unique index cadence_runs_contact_anchor_unique_idx
on public.cadence_runs (contact_id, anchor_at);

create index cadence_runs_status_contact_idx
on public.cadence_runs (status, contact_id);

create trigger cadence_runs_set_updated_at
before update on public.cadence_runs
for each row
execute function public.set_updated_at();

alter table public.cadence_runs enable row level security;

revoke all on public.cadence_runs from public, anon, authenticated;
grant select on public.cadence_runs to authenticated;
grant all on public.cadence_runs to service_role;
grant usage on type public.cadence_run_status to authenticated, service_role;

create policy cadence_runs_select_visible
on public.cadence_runs
for select
to authenticated
using (public.can_see_contact(contact_id));

alter table public.tasks
add constraint tasks_cadence_run_id_fkey
foreign key (cadence_run_id)
references public.cadence_runs (id)
on delete set null;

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
  timing_day jsonb;
  previous_day integer := 0;
  current_day integer;
begin
  if not public.has_permission('templates.edit') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to edit automation messages';
  end if;

  if p_code is null
    or p_code not in (
      'M5'::public.automation_code,
      'M6'::public.automation_code,
      'M7'::public.automation_code,
      'M8'::public.automation_code,
      'M9'::public.automation_code
    )
  then
    raise exception using
      errcode = '22023',
      message = 'Unsupported automation code';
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
  elsif p_code = 'M6'::public.automation_code then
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
  elsif p_code = 'M7'::public.automation_code then
    if pg_catalog.jsonb_typeof(p_timing) is distinct from 'object' then
      raise exception using
        errcode = '22023',
        message = 'Invalid M7 timing';
    end if;

    if p_timing - array['days_after', 'at'] <> '{}'::jsonb
      or pg_catalog.jsonb_typeof(p_timing -> 'days_after')
        is distinct from 'number'
      or p_timing ->> 'days_after' <> '1'
      or p_timing ->> 'at' is null
      or p_timing ->> 'at'
        !~ '^((0[89]|1[0-7]):(00|30)|18:00)$'
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid M7 timing';
    end if;
  elsif p_code = 'M8'::public.automation_code then
    if p_timing is distinct from '{}'::jsonb then
      raise exception using
        errcode = '22023',
        message = 'Invalid M8 timing';
    end if;
  else
    if pg_catalog.jsonb_typeof(p_timing) is distinct from 'object'
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid M9 timing';
    end if;

    if p_timing - 'days' <> '{}'::jsonb
      or pg_catalog.jsonb_typeof(p_timing -> 'days')
        is distinct from 'array'
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid M9 timing';
    end if;

    if pg_catalog.jsonb_array_length(p_timing -> 'days') not between 1 and 5
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid M9 timing';
    end if;

    for timing_day in
      select value
      from pg_catalog.jsonb_array_elements(p_timing -> 'days')
    loop
      if pg_catalog.jsonb_typeof(timing_day) is distinct from 'number'
        or timing_day::text !~ '^([1-9]|[12][0-9]|30)$'
      then
        raise exception using
          errcode = '22023',
          message = 'Invalid M9 timing';
      end if;

      current_day := (timing_day #>> '{}')::integer;
      if current_day <= previous_day then
        raise exception using
          errcode = '22023',
          message = 'Invalid M9 timing';
      end if;
      previous_day := current_day;
    end loop;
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

  if not timing_changed
    or p_code not in (
      'M5'::public.automation_code,
      'M6'::public.automation_code
    )
  then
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

create or replace function public.update_follow_up_settings(
  p_auto_lost_days integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('templates.edit') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to edit follow-up settings';
  end if;

  if p_auto_lost_days is null or p_auto_lost_days not between 1 and 60 then
    raise exception using
      errcode = '22023',
      message = 'auto_lost_days must be between 1 and 60';
  end if;

  update public.app_settings
  set auto_lost_days = p_auto_lost_days,
      updated_by = auth.uid()
  where id = 1;
end;
$$;

revoke all on function public.update_follow_up_settings(integer)
from public, anon, authenticated;
grant execute on function public.update_follow_up_settings(integer)
to authenticated;

create or replace function public.add_no_show_task_suggestion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.origin = 'no_show'::public.task_origin
    and new.suggested_message is null
  then
    select message.template
    into new.suggested_message
    from public.automation_messages as message
    where message.code = 'M8'::public.automation_code
      and message.enabled;
  end if;

  return new;
end;
$$;

revoke all on function public.add_no_show_task_suggestion()
from public, anon, authenticated;

create trigger tasks_add_no_show_suggestion
before insert on public.tasks
for each row
execute function public.add_no_show_task_suggestion();

create or replace function public.stop_contact_cadence_runs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stop_reason text;
  run_ids uuid[] := array[]::uuid[];
  run_record public.cadence_runs%rowtype;
  event_actor_kind public.actor_kind;
  event_actor_id uuid;
begin
  if new.last_inbound_at is not null
    and (
      old.last_inbound_at is null
      or new.last_inbound_at > old.last_inbound_at
    )
  then
    v_stop_reason := 'reply';
  elsif not old.opt_out and new.opt_out then
    v_stop_reason := 'opt_out';
  elsif not old.automations_paused and new.automations_paused then
    v_stop_reason := 'paused';
  else
    return new;
  end if;

  select actor.actor_kind, actor.actor_id
  into event_actor_kind, event_actor_id
  from public.activity_actor() as actor;

  for run_record in
    select run.*
    from public.cadence_runs as run
    where run.contact_id = new.id
      and run.status = 'active'::public.cadence_run_status
    order by run.id
    for update
  loop
    run_ids := pg_catalog.array_append(run_ids, run_record.id);
  end loop;

  if pg_catalog.cardinality(run_ids) = 0 then
    return new;
  end if;

  update public.cadence_runs
  set status = 'stopped'::public.cadence_run_status,
      stop_reason = v_stop_reason
  where id = any(run_ids);

  update public.tasks
  set status = 'cancelled'::public.task_status
  where cadence_run_id = any(run_ids)
    and origin = 'cadence'::public.task_origin
    and status = 'open'::public.task_status;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  select
    new.id,
    'cadence_stopped'::public.activity_type,
    pg_catalog.jsonb_build_object('reason', v_stop_reason),
    event_actor_kind,
    event_actor_id
  from pg_catalog.unnest(run_ids) as run_id;

  return new;
end;
$$;

revoke all on function public.stop_contact_cadence_runs()
from public, anon, authenticated;

create trigger contacts_stop_cadence_runs
after update of last_inbound_at, automations_paused, opt_out
on public.contacts
for each row
execute function public.stop_contact_cadence_runs();

create or replace function public.apply_mark_lost(
  p_contact_id uuid,
  p_reason_id uuid,
  p_comment text,
  p_expected_price numeric,
  p_where text,
  p_variant_id uuid,
  p_back_in_stock_alert boolean,
  p_recovery_date date,
  p_actor_kind public.actor_kind,
  p_actor_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  reason_record public.lost_reasons%rowtype;
  lost_stage_id uuid;
  today_sp date;
  final_recovery_date date;
  final_comment text;
  final_expected_price numeric(12, 2);
  final_where text;
  final_variant_id uuid;
  final_back_in_stock_alert boolean;
  final_product_id uuid;
  final_product_label text;
  final_variant_color text;
  event_payload jsonb;
begin
  if auth.uid() is not null
    and not coalesce(public.can_see_contact(p_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  if p_reason_id is null then
    raise exception using
      errcode = '22023',
      message = 'Lost reason is required';
  end if;

  today_sp := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
  final_comment := nullif(pg_catalog.btrim(p_comment), '');

  if final_comment is not null
    and pg_catalog.char_length(final_comment) > 1000
  then
    raise exception using
      errcode = '22023',
      message = 'Lost comment cannot exceed 1000 characters';
  end if;

  if p_recovery_date is not null and p_recovery_date < today_sp then
    raise exception using
      errcode = '22023',
      message = 'Recovery date cannot be in the past';
  end if;

  perform pg_catalog.set_config('app.pipeline_rpc', 'on', true);

  begin
    select contact.*
    into contact_record
    from public.contacts as contact
    where contact.id = p_contact_id
    for update;

    if not found then
      raise exception using
        errcode = '42501',
        message = 'Contact is not visible';
    end if;

    if auth.uid() is not null
      and not coalesce(public.can_see_contact(p_contact_id), false)
    then
      raise exception using
        errcode = '42501',
        message = 'Contact is not visible';
    end if;

    select reason.*
    into reason_record
    from public.lost_reasons as reason
    where reason.id = p_reason_id
      and reason.active;

    if not found then
      raise exception using
        errcode = '22023',
        message = 'Lost reason must be active';
    end if;

    if exists (
      select 1
      from public.pipeline_stages as stage
      where stage.id = contact_record.stage_id
        and stage.system_kind = 'won'
    ) then
      raise exception using
        errcode = '42501',
        message = 'Sale must be reverted first';
    end if;

    select stage.id
    into lost_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'lost'
      and stage.active;

    if not found then
      raise exception using
        errcode = '22023',
        message = 'Lost stage must be active';
    end if;

    if reason_record.system_kind = 'price'
      and p_expected_price is not null
      and p_expected_price < 0
    then
      raise exception using
        errcode = '22023',
        message = 'Expected price must be nonnegative';
    end if;

    if reason_record.system_kind = 'bought_elsewhere'
      and p_where is not null
      and pg_catalog.char_length(pg_catalog.btrim(p_where)) > 200
    then
      raise exception using
        errcode = '22023',
        message = 'Where cannot exceed 200 characters';
    end if;

    if reason_record.system_kind = 'unavailable' then
      if p_variant_id is null or not exists (
        select 1
        from public.product_variants as variant
        where variant.id = p_variant_id
      ) then
        raise exception using
          errcode = '22023',
          message = 'Variant is required for unavailable reason';
      end if;
    end if;

    final_recovery_date := coalesce(
      p_recovery_date,
      today_sp + reason_record.recovery_delay_days
    );
    final_expected_price := case
      when reason_record.system_kind = 'price' then p_expected_price
      else null
    end;
    final_where := case
      when reason_record.system_kind = 'bought_elsewhere'
        then nullif(pg_catalog.btrim(p_where), '')
      else null
    end;
    final_variant_id := case
      when reason_record.system_kind = 'unavailable' then p_variant_id
      else null
    end;
    final_back_in_stock_alert := case
      when reason_record.system_kind = 'unavailable'
        then coalesce(p_back_in_stock_alert, false)
      else false
    end;

    event_payload := pg_catalog.jsonb_build_object(
      'reason_id', reason_record.id,
      'reason_label', reason_record.label,
      'reason_kind', reason_record.system_kind,
      'recovery_date', final_recovery_date,
      'comment', final_comment,
      'back_in_stock_alert', final_back_in_stock_alert
    );

    if final_expected_price is not null then
      event_payload := event_payload
        || pg_catalog.jsonb_build_object('expected_price', final_expected_price);
    end if;

    if final_where is not null then
      event_payload := event_payload
        || pg_catalog.jsonb_build_object('where', final_where);
    end if;

    if final_variant_id is not null then
      select product.id,
        pg_catalog.concat_ws(
          ' ',
          product.brand,
          product.model,
          product.version
        ),
        variant.color
      into final_product_id, final_product_label, final_variant_color
      from public.product_variants as variant
      join public.products as product on product.id = variant.product_id
      where variant.id = final_variant_id;

      event_payload := event_payload
        || pg_catalog.jsonb_build_object(
          'variant_id', final_variant_id,
          'product_id', final_product_id,
          'product_label', final_product_label,
          'variant_color', final_variant_color
        );
    end if;

    update public.contacts
    set stage_id = lost_stage_id,
        lost_reason_id = reason_record.id,
        lost_comment = final_comment,
        lost_at = pg_catalog.now(),
        lost_variant_id = final_variant_id,
        lost_expected_price = final_expected_price,
        lost_where = final_where,
        lost_back_in_stock_alert = final_back_in_stock_alert,
        recovery_date = final_recovery_date
    where id = p_contact_id;

    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id
    )
    values (
      p_contact_id,
      'lost',
      event_payload,
      p_actor_kind,
      p_actor_id
    );
  exception
    when others then
      perform pg_catalog.set_config('app.pipeline_rpc', '', true);
      raise;
  end;

  perform pg_catalog.set_config('app.pipeline_rpc', '', true);
end;
$$;

revoke all on function public.apply_mark_lost(
  uuid, uuid, text, numeric, text, uuid, boolean, date,
  public.actor_kind, uuid
)
from public, anon, authenticated;
grant execute on function public.apply_mark_lost(
  uuid, uuid, text, numeric, text, uuid, boolean, date,
  public.actor_kind, uuid
)
to service_role;

create or replace function public.mark_lost(
  p_contact_id uuid,
  p_reason_id uuid,
  p_comment text default null,
  p_expected_price numeric default null,
  p_where text default null,
  p_variant_id uuid default null,
  p_back_in_stock_alert boolean default false,
  p_recovery_date date default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_actor_kind public.actor_kind;
  event_actor_id uuid;
begin
  if not coalesce(public.can_see_contact(p_contact_id), false) then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  select actor.actor_kind, actor.actor_id
  into event_actor_kind, event_actor_id
  from public.activity_actor() as actor;

  perform public.apply_mark_lost(
    p_contact_id,
    p_reason_id,
    p_comment,
    p_expected_price,
    p_where,
    p_variant_id,
    p_back_in_stock_alert,
    p_recovery_date,
    event_actor_kind,
    event_actor_id
  );
end;
$$;

revoke all on function public.mark_lost(
  uuid, uuid, text, numeric, text, uuid, boolean, date
)
from public, anon, authenticated;
grant execute on function public.mark_lost(
  uuid, uuid, text, numeric, text, uuid, boolean, date
)
to authenticated;

create or replace function public.process_follow_ups(
  p_now timestamptz default pg_catalog.now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result_post_visit integer := 0;
  result_runs_started integer := 0;
  result_steps_created integer := 0;
  result_runs_stopped integer := 0;
  result_lost integer := 0;
  global_enabled boolean;
  store_timezone text;
  local_today date;
  m7_record public.automation_messages%rowtype;
  m9_record public.automation_messages%rowtype;
  m7_days_after integer;
  m7_at time;
  m9_days integer[];
  target_contact_id uuid;
  visit_record public.visits%rowtype;
  contact_record public.contacts%rowtype;
  run_record public.cadence_runs%rowtype;
  stage_kind public.stage_system_kind;
  due_date date;
  due_at timestamptz;
  scheduled_visit boolean;
  current_step integer;
  affected_rows integer;
  lost_reason_id uuid;
  lost_reason_active boolean;
  lost_due_at timestamptz;
begin
  select settings.automations_enabled
  into global_enabled
  from public.app_settings as settings
  where settings.id = 1;

  if not coalesce(global_enabled, true) then
    return pg_catalog.jsonb_build_object(
      'post_visit_created', 0,
      'runs_started', 0,
      'steps_created', 0,
      'runs_stopped', 0,
      'lost', 0
    );
  end if;

  select coalesce(settings.timezone, 'America/Sao_Paulo')
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;
  store_timezone := coalesce(store_timezone, 'America/Sao_Paulo');
  local_today := (p_now at time zone store_timezone)::date;

  select message.*
  into m7_record
  from public.automation_messages as message
  where message.code = 'M7'::public.automation_code;

  if coalesce(m7_record.enabled, false) then
    m7_days_after := (m7_record.timing ->> 'days_after')::integer;
    m7_at := (m7_record.timing ->> 'at')::time;

    for visit_record in
      select visit.*
      from public.visits as visit
      join public.contacts as contact
        on contact.id = visit.contact_id
      where visit.status = 'attended'::public.visit_status
        and (
          (p_now at time zone store_timezone)::date
          - (
            (visit.starts_at at time zone store_timezone)::date
            + m7_days_after
          )
        ) between 0 and 3
      order by visit.contact_id, visit.id
    loop
      select contact.*
      into contact_record
      from public.contacts as contact
      where contact.id = visit_record.contact_id
      for update skip locked;

      if not found then
        continue;
      end if;

      select visit.*
      into visit_record
      from public.visits as visit
      where visit.id = visit_record.id
        and visit.contact_id = contact_record.id
        and visit.status = 'attended'::public.visit_status
      for share;

      if not found
        or contact_record.assignee_kind <> 'user'::public.assignee_kind
        or contact_record.assignee_user_id is null
        or contact_record.opt_out
        or contact_record.automations_paused
        or exists (
          select 1
          from public.pipeline_stages as stage
          where stage.id = contact_record.stage_id
            and stage.system_kind in (
              'won'::public.stage_system_kind,
              'lost'::public.stage_system_kind
            )
        )
      then
        continue;
      end if;

      due_date :=
        (visit_record.starts_at at time zone store_timezone)::date
        + m7_days_after;
      due_at := (due_date::timestamp + m7_at) at time zone store_timezone;

      insert into public.tasks (
        title,
        type,
        contact_id,
        assignee_id,
        due_at,
        priority,
        suggested_message,
        origin,
        visit_id,
        dedupe_key
      )
      values (
        'Retornar para quem visitou ontem',
        'whatsapp'::public.task_type,
        contact_record.id,
        contact_record.assignee_user_id,
        due_at,
        'normal'::public.task_priority,
        m7_record.template,
        'post_visit'::public.task_origin,
        visit_record.id,
        'post_visit:' || visit_record.id::text
      )
      on conflict (dedupe_key) do nothing;

      get diagnostics affected_rows = row_count;
      result_post_visit := result_post_visit + affected_rows;
    end loop;
  end if;

  select message.*
  into m9_record
  from public.automation_messages as message
  where message.code = 'M9'::public.automation_code;

  if coalesce(m9_record.enabled, false)
    and pg_catalog.jsonb_typeof(m9_record.timing -> 'days') = 'array'
  then
    select pg_catalog.array_agg(
      (element.value #>> '{}')::integer
      order by element.ordinality
    )
    into m9_days
    from pg_catalog.jsonb_array_elements(m9_record.timing -> 'days')
      with ordinality as element(value, ordinality);

    for target_contact_id in
      select contact.id
      from public.contacts as contact
      join public.pipeline_stages as stage
        on stage.id = contact.stage_id
      where stage.system_kind in (
          'negotiating'::public.stage_system_kind,
          'attended'::public.stage_system_kind
        )
        and contact.assignee_kind = 'user'::public.assignee_kind
        and contact.assignee_user_id is not null
        and not contact.opt_out
        and not contact.automations_paused
        and contact.last_outbound_at is not null
        and (
          contact.last_inbound_at is null
          or contact.last_inbound_at < contact.last_outbound_at
        )
        and not exists (
          select 1
          from public.visits as visit
          where visit.contact_id = contact.id
            and visit.status = 'scheduled'::public.visit_status
        )
        and not exists (
          select 1
          from public.cadence_runs as run
          where run.contact_id = contact.id
            and run.status = 'active'::public.cadence_run_status
        )
        and p_now >= contact.last_outbound_at
          + (m9_days[1] * interval '1 day')
        and p_now < contact.last_outbound_at
          + (
            m9_days[pg_catalog.cardinality(m9_days)]
            * interval '1 day'
          )
      order by contact.id
    loop
      select contact.*
      into contact_record
      from public.contacts as contact
      where contact.id = target_contact_id
      for update skip locked;

      if not found then
        continue;
      end if;

      if contact_record.assignee_kind <> 'user'::public.assignee_kind
        or contact_record.assignee_user_id is null
        or contact_record.opt_out
        or contact_record.automations_paused
        or contact_record.last_outbound_at is null
        or (
          contact_record.last_inbound_at is not null
          and contact_record.last_inbound_at >= contact_record.last_outbound_at
        )
        or exists (
          select 1
          from public.visits as visit
          where visit.contact_id = contact_record.id
            and visit.status = 'scheduled'::public.visit_status
        )
        or exists (
          select 1
          from public.cadence_runs as run
          where run.contact_id = contact_record.id
            and run.status = 'active'::public.cadence_run_status
        )
      then
        continue;
      end if;

      select stage.system_kind
      into stage_kind
      from public.pipeline_stages as stage
      where stage.id = contact_record.stage_id;

      if stage_kind is null or stage_kind not in (
        'negotiating'::public.stage_system_kind,
        'attended'::public.stage_system_kind
      )
        or p_now < contact_record.last_outbound_at
          + (m9_days[1] * interval '1 day')
        or p_now >= contact_record.last_outbound_at
          + (
            m9_days[pg_catalog.cardinality(m9_days)]
            * interval '1 day'
          )
      then
        continue;
      end if;

      insert into public.cadence_runs (
        contact_id,
        anchor_at,
        total_steps
      )
      values (
        contact_record.id,
        contact_record.last_outbound_at,
        pg_catalog.cardinality(m9_days)::smallint
      )
      on conflict do nothing;

      get diagnostics affected_rows = row_count;
      if affected_rows > 0 then
        result_runs_started := result_runs_started + 1;
        insert into public.activities (
          contact_id,
          type,
          payload,
          actor_kind,
          actor_id
        )
        values (
          contact_record.id,
          'cadence_started'::public.activity_type,
          pg_catalog.jsonb_build_object(
            'anchor_at', contact_record.last_outbound_at,
            'total_steps', pg_catalog.cardinality(m9_days)
          ),
          'system'::public.actor_kind,
          null
        );
      end if;
    end loop;
  end if;

  for target_contact_id in
    select distinct run.contact_id
    from public.cadence_runs as run
    where run.status = 'active'::public.cadence_run_status
    order by run.contact_id
  loop
    select contact.*
    into contact_record
    from public.contacts as contact
    where contact.id = target_contact_id
    for update skip locked;

    if not found then
      continue;
    end if;

    select run.*
    into run_record
    from public.cadence_runs as run
    where run.contact_id = target_contact_id
      and run.status = 'active'::public.cadence_run_status
    for update;

    if not found then
      continue;
    end if;

    select stage.system_kind
    into stage_kind
    from public.pipeline_stages as stage
    where stage.id = contact_record.stage_id;

    if stage_kind = 'lost'::public.stage_system_kind then
      update public.cadence_runs
      set status = 'completed'::public.cadence_run_status
      where id = run_record.id
        and status = 'active'::public.cadence_run_status;

      update public.tasks
      set status = 'cancelled'::public.task_status
      where cadence_run_id = run_record.id
        and origin = 'cadence'::public.task_origin
        and status = 'open'::public.task_status;
      continue;
    end if;

    select exists (
      select 1
      from public.visits as visit
      where visit.contact_id = contact_record.id
        and visit.status = 'scheduled'::public.visit_status
    )
    into scheduled_visit;

    if contact_record.opt_out
      or contact_record.automations_paused
      or not coalesce(m9_record.enabled, false)
      or stage_kind = 'won'::public.stage_system_kind
      or stage_kind is null
      or stage_kind not in (
        'negotiating'::public.stage_system_kind,
        'attended'::public.stage_system_kind
      )
      or scheduled_visit
      or contact_record.assignee_kind <> 'user'::public.assignee_kind
      or contact_record.assignee_user_id is null
    then
      update public.cadence_runs
      set status = 'stopped'::public.cadence_run_status,
        stop_reason = case
          when contact_record.opt_out then 'opt_out'
          when contact_record.automations_paused then 'paused'
          else 'ineligible'
        end
      where id = run_record.id;

      update public.tasks
      set status = 'cancelled'::public.task_status
      where cadence_run_id = run_record.id
        and origin = 'cadence'::public.task_origin
        and status = 'open'::public.task_status;

      insert into public.activities (
        contact_id,
        type,
        payload,
        actor_kind,
        actor_id
      )
      values (
        contact_record.id,
        'cadence_stopped'::public.activity_type,
        pg_catalog.jsonb_build_object(
          'reason',
          case
            when contact_record.opt_out then 'opt_out'
            when contact_record.automations_paused then 'paused'
            else 'ineligible'
          end
        ),
        'system'::public.actor_kind,
        null
      );
      result_runs_stopped := result_runs_stopped + 1;
      continue;
    end if;

    if m9_days is null then
      select pg_catalog.array_agg(
        (element.value #>> '{}')::integer
        order by element.ordinality
      )
      into m9_days
      from pg_catalog.jsonb_array_elements(m9_record.timing -> 'days')
        with ordinality as element(value, ordinality);
    end if;

    current_step := 0;
    for affected_rows in 1..least(
      run_record.total_steps::integer,
      pg_catalog.cardinality(m9_days)
    )
    loop
      if p_now >= run_record.anchor_at
        + (m9_days[affected_rows] * interval '1 day')
      then
        current_step := affected_rows;
      end if;
    end loop;

    if current_step > run_record.last_step then
      if run_record.last_step > 0 then
        update public.tasks
        set status = 'cancelled'::public.task_status
        where cadence_run_id = run_record.id
          and origin = 'cadence'::public.task_origin
          and status = 'open'::public.task_status;
      end if;

      insert into public.tasks (
        title,
        type,
        contact_id,
        assignee_id,
        due_at,
        priority,
        suggested_message,
        origin,
        cadence_run_id,
        dedupe_key
      )
      values (
        case
          when current_step = run_record.total_steps
            then pg_catalog.format(
              'Follow-up %s de %s sem resposta',
              current_step,
              run_record.total_steps
            )
          else pg_catalog.format(
            'Follow-up %s de %s',
            current_step,
            run_record.total_steps
          )
        end,
        'whatsapp'::public.task_type,
        contact_record.id,
        contact_record.assignee_user_id,
        run_record.anchor_at + (m9_days[current_step] * interval '1 day'),
        case
          when current_step = run_record.total_steps
            then 'high'::public.task_priority
          else 'normal'::public.task_priority
        end,
        m9_record.template,
        'cadence'::public.task_origin,
        run_record.id,
        pg_catalog.format('cadence:%s:%s', run_record.id, current_step)
      )
      on conflict (dedupe_key) do nothing;

      get diagnostics affected_rows = row_count;
      result_steps_created := result_steps_created + affected_rows;

      update public.cadence_runs
      set last_step = current_step,
          last_step_at = p_now
      where id = run_record.id;
      run_record.last_step := current_step::smallint;
      run_record.last_step_at := p_now;
    end if;

    lost_due_at := greatest(
      run_record.anchor_at
        + (m9_days[run_record.total_steps] * interval '1 day'),
      run_record.last_step_at
    ) + (
      coalesce(
        (
          select settings.auto_lost_days
          from public.app_settings as settings
          where settings.id = 1
        ),
        7
      ) * interval '1 day'
    );

    if run_record.last_step = run_record.total_steps
      and current_step = run_record.total_steps
      and p_now >= lost_due_at
    then
      select reason.id, reason.active
      into lost_reason_id, lost_reason_active
      from public.lost_reasons as reason
      where reason.system_kind = 'stopped_responding';

      if lost_reason_id is null or not coalesce(lost_reason_active, false) then
        update public.cadence_runs
        set status = 'stopped'::public.cadence_run_status,
            stop_reason = 'no_lost_reason'
        where id = run_record.id;

        update public.tasks
        set status = 'cancelled'::public.task_status
        where cadence_run_id = run_record.id
          and origin = 'cadence'::public.task_origin
          and status = 'open'::public.task_status;

        insert into public.activities (
          contact_id,
          type,
          payload,
          actor_kind,
          actor_id
        )
        values (
          contact_record.id,
          'cadence_stopped'::public.activity_type,
          pg_catalog.jsonb_build_object('reason', 'no_lost_reason'),
          'system'::public.actor_kind,
          null
        );
        result_runs_stopped := result_runs_stopped + 1;
      else
        perform public.apply_mark_lost(
          contact_record.id,
          lost_reason_id,
          'Sem resposta após o último follow-up',
          null,
          null,
          null,
          false,
          null,
          'system'::public.actor_kind,
          null
        );

        update public.cadence_runs
        set status = 'lost'::public.cadence_run_status,
            lost_at = p_now
        where id = run_record.id;

        insert into public.activities (
          contact_id,
          type,
          payload,
          actor_kind,
          actor_id
        )
        values (
          contact_record.id,
          'auto_lost'::public.activity_type,
          pg_catalog.jsonb_build_object(
            'reason_id', lost_reason_id,
            'lost_at', p_now,
            'due_at', lost_due_at
          ),
          'system'::public.actor_kind,
          null
        );
        result_lost := result_lost + 1;
      end if;
    end if;
  end loop;

  return pg_catalog.jsonb_build_object(
    'post_visit_created', result_post_visit,
    'runs_started', result_runs_started,
    'steps_created', result_steps_created,
    'runs_stopped', result_runs_stopped,
    'lost', result_lost
  );
end;
$$;

revoke all on function public.process_follow_ups(timestamptz)
from public, anon, authenticated;
grant execute on function public.process_follow_ups(timestamptz)
to service_role;
