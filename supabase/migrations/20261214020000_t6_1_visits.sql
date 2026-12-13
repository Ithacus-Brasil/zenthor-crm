create type public.visit_status as enum (
  'scheduled',
  'attended',
  'no_show',
  'cancelled',
  'rescheduled'
);

create type public.visit_created_by_kind as enum ('user', 'ai');

create type public.task_type as enum ('call', 'whatsapp', 'visit', 'other');

create type public.task_priority as enum ('low', 'normal', 'high');

create type public.task_status as enum ('open', 'done', 'cancelled');

create type public.task_origin as enum (
  'manual',
  'post_visit',
  'no_show',
  'cadence',
  'recovery',
  'back_in_stock',
  'reschedule'
);

create type public.automation_code as enum (
  'M5',
  'M6',
  'M7',
  'M8',
  'M9',
  'M10',
  'M11'
);

create type public.automation_send_mode as enum ('automatic', 'assisted');

create type public.scheduled_message_status as enum (
  'scheduled',
  'sent',
  'skipped',
  'cancelled',
  'failed'
);

create table public.automation_messages (
  code public.automation_code primary key,
  name_pt text not null,
  enabled boolean not null,
  template text not null,
  timing jsonb not null,
  send_mode public.automation_send_mode not null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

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
    'M5',
    'Bom dia do dia da visita',
    true,
    'Bom dia, {nome}! Passando para confirmar sua visita hoje às {hora} na {loja}. Qualquer coisa é só chamar por aqui.',
    '{"at":"08:00"}'::jsonb,
    'automatic'
  ),
  (
    'M6',
    'Lembrete antes da visita',
    false,
    'Oi, {nome}! Falta pouco para a sua visita às {hora} na {loja}. Estamos te esperando!',
    '{"minutes_before":30}'::jsonb,
    'automatic'
  );

create table public.visits (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null
    references public.contacts (id) on delete cascade,
  seller_id uuid not null
    references public.profiles (id) on delete restrict,
  product_id uuid references public.products (id) on delete set null,
  starts_at timestamptz not null,
  duration_min smallint not null default 60
    constraint visits_duration_valid check (duration_min between 15 and 240),
  status public.visit_status not null default 'scheduled',
  rescheduled_to uuid
    references public.visits (id) on delete set null,
  created_by_kind public.visit_created_by_kind not null default 'user',
  created_by uuid references public.profiles (id) on delete set null,
  notes text,
  send_reminder_m6 boolean not null default false,
  cancel_reason text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create unique index visits_one_scheduled_per_contact_idx
on public.visits (contact_id)
where status = 'scheduled'::public.visit_status;

create index visits_starts_at_idx on public.visits (starts_at);

create index visits_seller_starts_at_idx
on public.visits (seller_id, starts_at);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  type public.task_type not null,
  contact_id uuid references public.contacts (id) on delete set null,
  assignee_id uuid not null
    references public.profiles (id) on delete restrict,
  due_at timestamptz not null,
  priority public.task_priority not null default 'normal',
  status public.task_status not null default 'open',
  suggested_message text,
  origin public.task_origin not null default 'manual',
  visit_id uuid references public.visits (id) on delete set null,
  cadence_run_id uuid,
  dedupe_key text unique,
  completed_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index tasks_assignee_due_at_idx on public.tasks (assignee_id, due_at);

create table public.scheduled_messages (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null
    references public.contacts (id) on delete cascade,
  conversation_id uuid references public.conversations (id) on delete set null,
  visit_id uuid references public.visits (id) on delete cascade,
  code public.automation_code not null,
  scheduled_for timestamptz not null,
  status public.scheduled_message_status not null default 'scheduled',
  skip_reason text,
  message_id uuid references public.messages (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create unique index scheduled_messages_visit_code_scheduled_idx
on public.scheduled_messages (visit_id, code)
where status = 'scheduled'::public.scheduled_message_status;

create index scheduled_messages_contact_scheduled_for_idx
on public.scheduled_messages (contact_id, scheduled_for);

create trigger automation_messages_set_updated_at
before update on public.automation_messages
for each row
execute function public.set_updated_at();

create trigger visits_set_updated_at
before update on public.visits
for each row
execute function public.set_updated_at();

create trigger tasks_set_updated_at
before update on public.tasks
for each row
execute function public.set_updated_at();

create trigger scheduled_messages_set_updated_at
before update on public.scheduled_messages
for each row
execute function public.set_updated_at();

create or replace function public.cleanup_contact_outcome_visit_work()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_stage_kind public.stage_system_kind;
  new_stage_kind public.stage_system_kind;
begin
  select stage.system_kind
  into old_stage_kind
  from public.pipeline_stages as stage
  where stage.id = old.stage_id;

  select stage.system_kind
  into new_stage_kind
  from public.pipeline_stages as stage
  where stage.id = new.stage_id;

  if new_stage_kind = 'won'::public.stage_system_kind
    and old_stage_kind is distinct from 'won'::public.stage_system_kind
  then
    update public.scheduled_messages
    set status = 'cancelled'::public.scheduled_message_status,
        skip_reason = 'contact_won'
    where contact_id = new.id
      and status = 'scheduled'::public.scheduled_message_status;
  elsif new_stage_kind = 'lost'::public.stage_system_kind
    and old_stage_kind is distinct from 'lost'::public.stage_system_kind
  then
    update public.visits
    set status = 'cancelled'::public.visit_status,
        cancel_reason = 'contact_lost'
    where contact_id = new.id
      and status = 'scheduled'::public.visit_status;

    update public.scheduled_messages
    set status = 'cancelled'::public.scheduled_message_status,
        skip_reason = 'contact_lost'
    where contact_id = new.id
      and status = 'scheduled'::public.scheduled_message_status;

    update public.tasks
    set status = 'cancelled'::public.task_status
    where contact_id = new.id
      and status = 'open'::public.task_status;
  end if;

  return new;
end;
$$;

revoke all on function public.cleanup_contact_outcome_visit_work()
from public, anon, authenticated;

create trigger contacts_cleanup_outcome_visit_work
after update of stage_id on public.contacts
for each row
execute function public.cleanup_contact_outcome_visit_work();

create or replace function public.reassign_open_contact_tasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.assignee_user_id is not null
    and old.assignee_user_id is distinct from new.assignee_user_id
    and new.assignee_kind = 'user'::public.assignee_kind
    and new.assignee_user_id is not null
  then
    update public.tasks
    set assignee_id = new.assignee_user_id
    where contact_id = new.id
      and assignee_id = old.assignee_user_id
      and status = 'open'::public.task_status;
  end if;

  return new;
end;
$$;

revoke all on function public.reassign_open_contact_tasks()
from public, anon, authenticated;

create trigger contacts_reassign_open_tasks
after update of assignee_user_id on public.contacts
for each row
execute function public.reassign_open_contact_tasks();

alter table public.automation_messages enable row level security;
alter table public.visits enable row level security;
alter table public.tasks enable row level security;
alter table public.scheduled_messages enable row level security;

revoke all on public.automation_messages, public.visits, public.tasks,
  public.scheduled_messages
from public, anon, authenticated;

grant select on public.automation_messages to authenticated;
grant update (enabled, template, timing, updated_by)
on public.automation_messages to authenticated;
grant select on public.visits, public.scheduled_messages to authenticated;
grant select, insert on public.tasks to authenticated;
grant update (
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  priority,
  status,
  suggested_message,
  completed_at
)
on public.tasks to authenticated;

create policy automation_messages_select_active
on public.automation_messages
for select
to authenticated
using (public.current_role_key() is not null);

create policy automation_messages_update_templates
on public.automation_messages
for update
to authenticated
using (public.has_permission('templates.edit'))
with check (public.has_permission('templates.edit'));

create policy visits_select_visible
on public.visits
for select
to authenticated
using (public.can_see_contact(contact_id));

create policy tasks_select_assigned_or_manager
on public.tasks
for select
to authenticated
using (
  public.current_role_key() is not null
  and (
    public.has_permission('contacts.view_all')
    or assignee_id = auth.uid()
  )
);

create policy tasks_insert_authorized
on public.tasks
for insert
to authenticated
with check (
  public.current_role_key() is not null
  and (
    public.has_permission('contacts.reassign')
    or assignee_id = auth.uid()
  )
  and exists (
    select 1
    from public.profiles as assignee
    where assignee.id = assignee_id
      and assignee.active
      and assignee.role_key is not null
  )
  and origin = 'manual'::public.task_origin
  and dedupe_key is null
  and visit_id is null
  and cadence_run_id is null
  and (contact_id is null or public.can_see_contact(contact_id))
);

create policy tasks_update_assigned_or_manager
on public.tasks
for update
to authenticated
using (
  public.current_role_key() is not null
  and (
    assignee_id = auth.uid()
    or public.has_permission('contacts.view_all')
  )
)
with check (
  public.current_role_key() is not null
  and (
    public.has_permission('contacts.view_all')
    or assignee_id = auth.uid()
  )
  and (contact_id is null or public.can_see_contact(contact_id))
);

create policy scheduled_messages_select_visible
on public.scheduled_messages
for select
to authenticated
using (public.can_see_contact(contact_id));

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
  m6_minutes_before integer;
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

  if p_send_m6
    and p_starts_at - p_planned_at >= interval '2 hours'
  then
    select (message.timing ->> 'minutes_before')::integer
    into m6_minutes_before
    from public.automation_messages as message
    where message.code = 'M6'::public.automation_code;

    if m6_minutes_before is not null then
      code := 'M6'::public.automation_code;
      scheduled_for :=
        p_starts_at - pg_catalog.make_interval(mins => m6_minutes_before);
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

create or replace function public.visit_fits_opening_hours(
  p_start timestamptz,
  p_duration_min integer
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  store_timezone text;
  local_start timestamp without time zone;
  local_end timestamp without time zone;
  opening_record public.opening_hours%rowtype;
begin
  if p_start is null or p_duration_min is null or p_duration_min <= 0 then
    return false;
  end if;

  select settings.timezone
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;

  if store_timezone is null then
    return false;
  end if;

  local_start := p_start at time zone store_timezone;
  local_end :=
    (p_start + pg_catalog.make_interval(mins => p_duration_min))
      at time zone store_timezone;

  if local_start::date <> local_end::date
    or exists (
      select 1
      from public.holidays as holiday
      where holiday.date = local_start::date
    )
  then
    return false;
  end if;

  select hours.*
  into opening_record
  from public.opening_hours as hours
  where hours.weekday = extract(dow from local_start)::smallint;

  if not found
    or opening_record.closed
    or opening_record.opens_at is null
    or opening_record.closes_at is null
  then
    return false;
  end if;

  return local_start::time >= opening_record.opens_at
    and local_end::time <= opening_record.closes_at;
end;
$$;

revoke all on function public.visit_fits_opening_hours(timestamptz, integer)
from public, anon, authenticated;

create or replace function public.add_visit_scheduled_messages(
  p_visit_id uuid,
  p_contact_id uuid,
  p_starts_at timestamptz,
  p_planned_at timestamptz,
  p_send_reminder_m6 boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  sales_conversation_id uuid;
begin
  select conversation.id
  into sales_conversation_id
  from public.conversations as conversation
  where conversation.contact_id = p_contact_id
    and conversation.inbox = 'sales'::public.inbox_kind
  order by conversation.last_message_at desc nulls last,
    conversation.created_at desc
  limit 1;

  insert into public.scheduled_messages (
    contact_id,
    conversation_id,
    visit_id,
    code,
    scheduled_for
  )
  select
    p_contact_id,
    sales_conversation_id,
    p_visit_id,
    planned.code,
    planned.scheduled_for
  from public.plan_visit_confirmations(
    p_starts_at,
    p_planned_at,
    p_send_reminder_m6
  ) as planned;
end;
$$;

revoke all on function public.add_visit_scheduled_messages(
  uuid,
  uuid,
  timestamptz,
  timestamptz,
  boolean
)
from public, anon, authenticated;

create or replace function public.schedule_visit(
  p_contact_id uuid,
  p_starts_at timestamptz,
  p_seller_id uuid default null,
  p_product_id uuid default null,
  p_duration_min smallint default 60,
  p_send_reminder_m6 boolean default null,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  contact_stage_kind public.stage_system_kind;
  visit_stage_id uuid;
  seller_id uuid;
  visit_id uuid;
  send_reminder_m6 boolean;
  m6_enabled boolean;
  planned_at timestamptz := pg_catalog.now();
begin
  if not coalesce(public.can_see_contact(p_contact_id), false) then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  if p_starts_at is null or p_starts_at <= planned_at then
    raise exception using
      errcode = '22023',
      message = 'Visit must be scheduled in the future';
  end if;

  if p_duration_min is null or p_duration_min not between 15 and 240 then
    raise exception using
      errcode = '22023',
      message = 'Visit duration must be between 15 and 240 minutes';
  end if;

  if not public.visit_fits_opening_hours(
    p_starts_at,
    p_duration_min::integer
  ) then
    raise exception using
      errcode = '22023',
      message = 'Visit outside opening hours';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = p_contact_id
  for update;

  if not found
    or not coalesce(public.can_see_contact(p_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_stage_kind = 'won'::public.stage_system_kind then
    raise exception using
      errcode = '22023',
      message = 'Won contacts cannot schedule visits';
  end if;

  if exists (
    select 1
    from public.visits as visit
    where visit.contact_id = p_contact_id
      and visit.status = 'scheduled'::public.visit_status
  ) then
    raise exception using
      errcode = '22023',
      message = 'Contact already has a scheduled visit';
  end if;

  seller_id := coalesce(
    p_seller_id,
    contact_record.assignee_user_id,
    auth.uid()
  );

  if not exists (
    select 1
    from public.profiles as seller
    where seller.id = seller_id
      and seller.active
      and seller.role_key is not null
  ) then
    raise exception using
      errcode = '22023',
      message = 'Seller must be active';
  end if;

  if seller_id is distinct from auth.uid()
    and not public.has_permission('contacts.reassign')
  then
    raise exception using
      errcode = '42501',
      message = 'Scheduling for another seller requires contacts.reassign';
  end if;

  if contact_record.assignee_user_id is distinct from seller_id
    or contact_record.assignee_kind is distinct from 'user'::public.assignee_kind
  then
    update public.contacts
    set assignee_kind = 'user'::public.assignee_kind,
        assignee_user_id = seller_id
    where id = p_contact_id;
  end if;

  if p_product_id is not null
    and not exists (
      select 1
      from public.products as product
      where product.id = p_product_id
        and product.active
    )
  then
    raise exception using
      errcode = '22023',
      message = 'Product must be active';
  end if;

  select stage.id
  into visit_stage_id
  from public.pipeline_stages as stage
  where stage.system_kind = 'visit_scheduled'::public.stage_system_kind
    and stage.active;

  if visit_stage_id is null then
    raise exception using
      errcode = '22023',
      message = 'Visit scheduled stage must be active';
  end if;

  select message.enabled
  into m6_enabled
  from public.automation_messages as message
  where message.code = 'M6'::public.automation_code;

  send_reminder_m6 := coalesce(p_send_reminder_m6, m6_enabled, false);

  insert into public.visits (
    contact_id,
    seller_id,
    product_id,
    starts_at,
    duration_min,
    created_by_kind,
    created_by,
    notes,
    send_reminder_m6
  )
  values (
    p_contact_id,
    seller_id,
    p_product_id,
    p_starts_at,
    p_duration_min,
    'user'::public.visit_created_by_kind,
    auth.uid(),
    p_notes,
    send_reminder_m6
  )
  returning id into visit_id;

  perform public.move_contact_stage(p_contact_id, visit_stage_id);

  perform public.add_visit_scheduled_messages(
    visit_id,
    p_contact_id,
    p_starts_at,
    planned_at,
    send_reminder_m6
  );

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    p_contact_id,
    'visit_scheduled'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'visit_id', visit_id,
      'starts_at', p_starts_at,
      'seller_id', seller_id,
      'product_id', p_product_id,
      'send_reminder_m6', send_reminder_m6
    ),
    'user'::public.actor_kind,
    auth.uid()
  );

  return visit_id;
end;
$$;

revoke all on function public.schedule_visit(
  uuid,
  timestamptz,
  uuid,
  uuid,
  smallint,
  boolean,
  text
)
from public, anon, authenticated;
grant execute on function public.schedule_visit(
  uuid,
  timestamptz,
  uuid,
  uuid,
  smallint,
  boolean,
  text
)
to authenticated;

-- Visit RPCs lock contacts before visits to avoid outcome-update deadlocks.
create or replace function public.reschedule_visit(
  p_visit_id uuid,
  p_starts_at timestamptz,
  p_seller_id uuid default null,
  p_send_reminder_m6 boolean default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_visit public.visits%rowtype;
  contact_record public.contacts%rowtype;
  visit_contact_id uuid;
  seller_id uuid;
  new_visit_id uuid;
  visit_stage_id uuid;
  send_reminder_m6 boolean;
  planned_at timestamptz := pg_catalog.now();
begin
  select visit.contact_id
  into visit_contact_id
  from public.visits as visit
  where visit.id = p_visit_id;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = visit_contact_id
  for update;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  select visit.*
  into old_visit
  from public.visits as visit
  where visit.id = p_visit_id
  for update;

  if not found
    or old_visit.contact_id is distinct from visit_contact_id
    or not coalesce(public.can_see_contact(old_visit.contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  if old_visit.status <> 'scheduled'::public.visit_status then
    raise exception using
      errcode = '22023',
      message = 'Visit is not scheduled';
  end if;

  if p_starts_at is null or p_starts_at <= planned_at then
    raise exception using
      errcode = '22023',
      message = 'Visit must be scheduled in the future';
  end if;

  if not public.visit_fits_opening_hours(
    p_starts_at,
    old_visit.duration_min::integer
  ) then
    raise exception using
      errcode = '22023',
      message = 'Visit outside opening hours';
  end if;

  seller_id := coalesce(p_seller_id, old_visit.seller_id);

  if not exists (
    select 1
    from public.profiles as seller
    where seller.id = seller_id
      and seller.active
      and seller.role_key is not null
  ) then
    raise exception using
      errcode = '22023',
      message = 'Seller must be active';
  end if;

  if seller_id is distinct from auth.uid()
    and not public.has_permission('contacts.reassign')
  then
    raise exception using
      errcode = '42501',
      message = 'Scheduling for another seller requires contacts.reassign';
  end if;

  if contact_record.assignee_user_id is distinct from seller_id
    or contact_record.assignee_kind is distinct from 'user'::public.assignee_kind
  then
    update public.contacts
    set assignee_kind = 'user'::public.assignee_kind,
        assignee_user_id = seller_id
    where id = old_visit.contact_id;
  end if;

  send_reminder_m6 :=
    coalesce(p_send_reminder_m6, old_visit.send_reminder_m6);

  select stage.id
  into visit_stage_id
  from public.pipeline_stages as stage
  where stage.system_kind = 'visit_scheduled'::public.stage_system_kind
    and stage.active;

  if visit_stage_id is null then
    raise exception using
      errcode = '22023',
      message = 'Visit scheduled stage must be active';
  end if;

  update public.visits
  set status = 'rescheduled'::public.visit_status
  where id = p_visit_id;

  update public.scheduled_messages
  set status = 'cancelled'::public.scheduled_message_status,
      skip_reason = 'rescheduled'
  where visit_id = p_visit_id
    and status = 'scheduled'::public.scheduled_message_status;

  insert into public.visits (
    contact_id,
    seller_id,
    product_id,
    starts_at,
    duration_min,
    created_by_kind,
    created_by,
    notes,
    send_reminder_m6
  )
  values (
    old_visit.contact_id,
    seller_id,
    old_visit.product_id,
    p_starts_at,
    old_visit.duration_min,
    'user'::public.visit_created_by_kind,
    auth.uid(),
    old_visit.notes,
    send_reminder_m6
  )
  returning id into new_visit_id;

  update public.visits
  set rescheduled_to = new_visit_id
  where id = p_visit_id;

  perform public.move_contact_stage(old_visit.contact_id, visit_stage_id);

  perform public.add_visit_scheduled_messages(
    new_visit_id,
    old_visit.contact_id,
    p_starts_at,
    planned_at,
    send_reminder_m6
  );

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    old_visit.contact_id,
    'visit_scheduled'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'visit_id', new_visit_id,
      'starts_at', p_starts_at,
      'seller_id', seller_id,
      'product_id', old_visit.product_id,
      'send_reminder_m6', send_reminder_m6,
      'rescheduled_from', p_visit_id
    ),
    'user'::public.actor_kind,
    auth.uid()
  );

  return new_visit_id;
end;
$$;

revoke all on function public.reschedule_visit(
  uuid,
  timestamptz,
  uuid,
  boolean
)
from public, anon, authenticated;
grant execute on function public.reschedule_visit(
  uuid,
  timestamptz,
  uuid,
  boolean
)
to authenticated;

create or replace function public.cancel_visit(
  p_visit_id uuid,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  visit_record public.visits%rowtype;
  contact_record public.contacts%rowtype;
  visit_contact_id uuid;
  contact_stage_kind public.stage_system_kind;
  negotiating_stage_id uuid;
begin
  select visit.contact_id
  into visit_contact_id
  from public.visits as visit
  where visit.id = p_visit_id;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = visit_contact_id
  for update;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  select visit.*
  into visit_record
  from public.visits as visit
  where visit.id = p_visit_id
  for update;

  if not found
    or visit_record.contact_id is distinct from visit_contact_id
    or not coalesce(public.can_see_contact(visit_record.contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  if visit_record.status <> 'scheduled'::public.visit_status then
    raise exception using
      errcode = '22023',
      message = 'Visit is not scheduled';
  end if;

  update public.visits
  set status = 'cancelled'::public.visit_status,
      cancel_reason = p_reason
  where id = p_visit_id;

  update public.scheduled_messages
  set status = 'cancelled'::public.scheduled_message_status,
      skip_reason = 'visit_cancelled'
  where visit_id = p_visit_id
    and status = 'scheduled'::public.scheduled_message_status;

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_stage_kind = 'visit_scheduled'::public.stage_system_kind then
    select stage.id
    into negotiating_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'negotiating'::public.stage_system_kind
      and stage.active;

    if negotiating_stage_id is null then
      raise exception using
        errcode = '22023',
        message = 'Negotiating stage must be active';
    end if;

    perform public.move_contact_stage(
      visit_record.contact_id,
      negotiating_stage_id
    );
  end if;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    visit_record.contact_id,
    'visit_cancelled'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'visit_id', p_visit_id,
      'reason', p_reason
    ),
    'user'::public.actor_kind,
    auth.uid()
  );
end;
$$;

revoke all on function public.cancel_visit(uuid, text)
from public, anon, authenticated;
grant execute on function public.cancel_visit(uuid, text)
to authenticated;

create or replace function public.mark_visit_attended(p_visit_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  visit_record public.visits%rowtype;
  contact_record public.contacts%rowtype;
  visit_contact_id uuid;
  store_timezone text;
  contact_stage_kind public.stage_system_kind;
  attended_stage_id uuid;
begin
  select visit.contact_id
  into visit_contact_id
  from public.visits as visit
  where visit.id = p_visit_id;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = visit_contact_id
  for update;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  select visit.*
  into visit_record
  from public.visits as visit
  where visit.id = p_visit_id
  for update;

  if not found
    or visit_record.contact_id is distinct from visit_contact_id
    or not coalesce(public.can_see_contact(visit_record.contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  if visit_record.status <> 'scheduled'::public.visit_status then
    raise exception using
      errcode = '22023',
      message = 'Visit is not scheduled';
  end if;

  select settings.timezone
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;

  if (visit_record.starts_at at time zone store_timezone)::date
    > (pg_catalog.now() at time zone store_timezone)::date
  then
    raise exception using
      errcode = '22023',
      message = 'Visit has not happened yet';
  end if;

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_stage_kind is distinct from 'won'::public.stage_system_kind then
    select stage.id
    into attended_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'attended'::public.stage_system_kind
      and stage.active;

    if attended_stage_id is null then
      raise exception using
        errcode = '22023',
        message = 'Attended stage must be active';
    end if;
  end if;

  update public.visits
  set status = 'attended'::public.visit_status
  where id = p_visit_id;

  update public.scheduled_messages
  set status = 'cancelled'::public.scheduled_message_status,
      skip_reason = 'visit_closed'
  where visit_id = p_visit_id
    and status = 'scheduled'::public.scheduled_message_status;

  if contact_stage_kind is distinct from 'won'::public.stage_system_kind then
    perform public.move_contact_stage(
      visit_record.contact_id,
      attended_stage_id
    );
  end if;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    visit_record.contact_id,
    'visit_attended'::public.activity_type,
    pg_catalog.jsonb_build_object('visit_id', p_visit_id),
    'user'::public.actor_kind,
    auth.uid()
  );
end;
$$;

revoke all on function public.mark_visit_attended(uuid)
from public, anon, authenticated;
grant execute on function public.mark_visit_attended(uuid)
to authenticated;

create or replace function public.mark_visit_no_show(p_visit_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  visit_record public.visits%rowtype;
  contact_record public.contacts%rowtype;
  visit_contact_id uuid;
  store_timezone text;
  negotiating_stage_id uuid;
  contact_stage_kind public.stage_system_kind;
  task_id uuid;
  contact_label text;
begin
  select visit.contact_id
  into visit_contact_id
  from public.visits as visit
  where visit.id = p_visit_id;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = visit_contact_id
  for update;

  if not found
    or not coalesce(public.can_see_contact(visit_contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  select visit.*
  into visit_record
  from public.visits as visit
  where visit.id = p_visit_id
  for update;

  if not found
    or visit_record.contact_id is distinct from visit_contact_id
    or not coalesce(public.can_see_contact(visit_record.contact_id), false)
  then
    raise exception using
      errcode = '42501',
      message = 'Visit is not visible';
  end if;

  if visit_record.status <> 'scheduled'::public.visit_status then
    raise exception using
      errcode = '22023',
      message = 'Visit is not scheduled';
  end if;

  select settings.timezone
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;

  if (visit_record.starts_at at time zone store_timezone)::date
    > (pg_catalog.now() at time zone store_timezone)::date
  then
    raise exception using
      errcode = '22023',
      message = 'Visit has not happened yet';
  end if;

  if pg_catalog.now() < visit_record.starts_at then
    raise exception using
      errcode = '22023',
      message = 'Visit has not started yet';
  end if;

  contact_label := nullif(pg_catalog.btrim(contact_record.name), '');

  if contact_label is null and contact_record.phone_e164 is not null then
    if contact_record.phone_e164 ~ '^\+55[0-9]{10,11}$' then
      contact_label :=
        '(' || pg_catalog.substr(contact_record.phone_e164, 4, 2)
        || ') '
        || pg_catalog.substr(
          contact_record.phone_e164
          , 6,
          pg_catalog.char_length(contact_record.phone_e164) - 9
        )
        || '-'
        || pg_catalog.right(contact_record.phone_e164, 4);
    else
      contact_label := contact_record.phone_e164;
    end if;
  end if;

  contact_label := coalesce(contact_label, 'contato');

  update public.visits
  set status = 'no_show'::public.visit_status
  where id = p_visit_id;

  update public.scheduled_messages
  set status = 'cancelled'::public.scheduled_message_status,
      skip_reason = 'visit_closed'
  where visit_id = p_visit_id
    and status = 'scheduled'::public.scheduled_message_status;

  insert into public.tasks (
    title,
    type,
    contact_id,
    assignee_id,
    due_at,
    priority,
    origin,
    visit_id,
    dedupe_key
  )
  values (
    'Reagendar visita de ' || contact_label,
    'whatsapp'::public.task_type,
    visit_record.contact_id,
    case
      when contact_record.assignee_kind = 'user'
        and contact_record.assignee_user_id is not null
        then contact_record.assignee_user_id
      else visit_record.seller_id
    end,
    pg_catalog.now(),
    'high'::public.task_priority,
    'no_show'::public.task_origin,
    p_visit_id,
    'no_show:' || p_visit_id::text
  )
  returning id into task_id;

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_stage_kind = 'visit_scheduled'::public.stage_system_kind then
    select stage.id
    into negotiating_stage_id
    from public.pipeline_stages as stage
    where stage.system_kind = 'negotiating'::public.stage_system_kind
      and stage.active;

    if negotiating_stage_id is null then
      raise exception using
        errcode = '22023',
        message = 'Negotiating stage must be active';
    end if;

    perform public.move_contact_stage(
      visit_record.contact_id,
      negotiating_stage_id
    );
  end if;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    visit_record.contact_id,
    'visit_no_show'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'visit_id', p_visit_id,
      'task_id', task_id
    ),
    'user'::public.actor_kind,
    auth.uid()
  );

  return task_id;
end;
$$;

revoke all on function public.mark_visit_no_show(uuid)
from public, anon, authenticated;
grant execute on function public.mark_visit_no_show(uuid)
to authenticated;

do $$
declare
  table_name text;
begin
  if exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
      and not puballtables
  )
  then
    foreach table_name in array array['visits', 'tasks']
    loop
      if not exists (
        select 1
        from pg_catalog.pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      )
      then
        execute pg_catalog.format(
          'alter publication supabase_realtime add table public.%I',
          table_name
        );
      end if;
    end loop;
  end if;
end;
$$;
