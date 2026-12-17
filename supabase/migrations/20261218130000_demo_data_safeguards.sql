create table public.deployment_environment (
  id smallint primary key default 1 constraint deployment_environment_singleton check (id = 1),
  name text not null constraint deployment_environment_name_valid check (
    name in ('local', 'staging', 'production')
  ),
  set_at timestamptz not null default pg_catalog.now()
);

alter table public.deployment_environment enable row level security;
revoke all on public.deployment_environment from public, anon, authenticated;
grant select on public.deployment_environment to authenticated;
grant all on public.deployment_environment to service_role;

create policy deployment_environment_select_active
on public.deployment_environment
for select
to authenticated
using (
  auth.uid() is not null
  and public.current_role_key() is not null
);

create or replace function public.guard_deployment_environment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.name = 'production' then
    raise exception using
      errcode = 'P0001',
      message = 'production_environment_is_immutable';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

create trigger deployment_environment_guard
before update or delete on public.deployment_environment
for each row
execute function public.guard_deployment_environment();

create or replace function public.current_deployment_environment()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select environment.name from public.deployment_environment as environment where environment.id = 1),
    'production'
  )
$$;

revoke all on function public.current_deployment_environment()
from public, anon;
grant execute on function public.current_deployment_environment()
to authenticated, service_role;

alter table public.contacts
add column is_demo boolean not null default false;

alter table public.conversations
add column is_demo boolean not null default false;

alter table public.messages
add column is_demo boolean not null default false;

alter table public.activities
add column is_demo boolean not null default false;

alter table public.sales
add column is_demo boolean not null default false;

alter table public.visits
add column is_demo boolean not null default false;

alter table public.tasks
add column is_demo boolean not null default false;

alter table public.scheduled_messages
add column is_demo boolean not null default false;

alter table public.cadence_runs
add column is_demo boolean not null default false;

alter table public.notifications
add column is_demo boolean not null default false;

alter table public.ai_usage_events
add column is_demo boolean not null default false;

alter table public.ai_turns
add column is_demo boolean not null default false;

create index contacts_is_demo_idx
on public.contacts (id)
where is_demo;

create or replace function public.guard_demo_contact_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  demo_seed_authorized boolean;
begin
  demo_seed_authorized :=
    pg_catalog.current_setting('app.demo_seed', true) = 'on'
    and (
      auth.role() = 'service_role'
      or session_user = 'postgres'
    );

  if tg_op = 'INSERT' then
    if new.is_demo and not coalesce(demo_seed_authorized, false) then
      raise exception using
        errcode = 'P0001',
        message = 'demo_flag_immutable';
    end if;
  elsif new.is_demo is distinct from old.is_demo
    and not coalesce(demo_seed_authorized, false)
  then
    raise exception using
      errcode = 'P0001',
      message = 'demo_flag_immutable';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_demo_contact_flag()
from public, anon, authenticated;

create trigger contacts_guard_demo_flag_immutable
before insert or update of is_demo on public.contacts
for each row
execute function public.guard_demo_contact_flag();

create or replace function public.reject_demo_in_production()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.is_demo
    and public.current_deployment_environment() = 'production'
  then
    raise exception using
      errcode = 'P0001',
      message = 'demo_data_not_allowed_in_production';
  end if;

  return new;
end;
$$;

revoke all on function public.reject_demo_in_production()
from public, anon, authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'contacts',
    'conversations',
    'messages',
    'activities',
    'sales',
    'visits',
    'tasks',
    'scheduled_messages',
    'cadence_runs',
    'notifications',
    'ai_usage_events',
    'ai_turns'
  ]
  loop
    execute pg_catalog.format(
      'create trigger %I before insert or update of is_demo on public.%I '
      'for each row execute function public.reject_demo_in_production()',
      table_name || '_reject_demo_in_production',
      table_name
    );
  end loop;
end;
$$;

drop trigger scheduled_messages_reject_demo_in_production
on public.scheduled_messages;
create trigger scheduled_messages_reject_demo_in_production
before insert or update on public.scheduled_messages
for each row
execute function public.reject_demo_in_production();

create or replace function public.inherit_scheduled_message_demo_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_is_demo boolean;
begin
  select contact.is_demo
  into contact_is_demo
  from public.contacts as contact
  where contact.id = new.contact_id;

  if contact_is_demo then
    new.is_demo := true;
  end if;

  return new;
end;
$$;

revoke all on function public.inherit_scheduled_message_demo_flag()
from public, anon, authenticated;

create trigger scheduled_messages_inherit_demo_flag
before insert or update of contact_id, is_demo on public.scheduled_messages
for each row
execute function public.inherit_scheduled_message_demo_flag();

create or replace function public.enforce_demo_contact_consistency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_is_demo boolean;
begin
  if tg_table_name = 'messages' then
    select contact.is_demo
    into contact_is_demo
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where conversation.id = new.conversation_id;
  elsif new.contact_id is not null then
    select contact.is_demo
    into contact_is_demo
    from public.contacts as contact
    where contact.id = new.contact_id;
  else
    return new;
  end if;

  if found then
    if contact_is_demo then
      new.is_demo := true;
    elsif new.is_demo then
      raise exception using
        errcode = 'P0001',
        message = 'demo_flag_mismatch';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_demo_contact_consistency()
from public, anon, authenticated;

create trigger conversations_demo_flag_consistency
before insert or update of contact_id, is_demo on public.conversations
for each row
execute function public.enforce_demo_contact_consistency();

create trigger messages_demo_flag_consistency
before insert or update of conversation_id, is_demo on public.messages
for each row
execute function public.enforce_demo_contact_consistency();

create trigger activities_demo_flag_consistency
before insert or update of contact_id, is_demo on public.activities
for each row
execute function public.enforce_demo_contact_consistency();

create trigger sales_demo_flag_consistency
before insert or update of contact_id, is_demo on public.sales
for each row
execute function public.enforce_demo_contact_consistency();

create trigger visits_demo_flag_consistency
before insert or update of contact_id, is_demo on public.visits
for each row
execute function public.enforce_demo_contact_consistency();

create trigger tasks_demo_flag_consistency
before insert or update of contact_id, is_demo on public.tasks
for each row
execute function public.enforce_demo_contact_consistency();

create or replace function public.ai_usage_budget_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_month date;
  v_alert_month date;
  v_budget numeric(10, 2);
  v_spent numeric;
  v_month_names text[] := array[
    'janeiro',
    'fevereiro',
    'março',
    'abril',
    'maio',
    'junho',
    'julho',
    'agosto',
    'setembro',
    'outubro',
    'novembro',
    'dezembro'
  ];
begin
  if new.is_demo then
    return new;
  end if;

  begin
    select coalesce(settings.timezone, 'America/Sao_Paulo')
    into v_timezone
    from public.store_settings as settings
    where settings.id = 1;

    v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');
    v_month := pg_catalog.date_trunc(
      'month',
      pg_catalog.now() at time zone v_timezone
    )::date;

    select settings.budget_alert_month
    into v_alert_month
    from public.cost_settings as settings
    where settings.id = 1;

    if v_alert_month = v_month then
      return new;
    end if;

    select settings.ai_budget_usd, settings.budget_alert_month
    into v_budget, v_alert_month
    from public.cost_settings as settings
    where settings.id = 1
    for update;

    if v_budget is null or v_alert_month = v_month then
      return new;
    end if;

    select coalesce(sum(coalesce(event.cost_usd, 0)), 0)
    into v_spent
    from public.ai_usage_events as event
    where not event.is_demo
      and event.created_at >= v_month::timestamp without time zone
        at time zone v_timezone
      and event.created_at < (v_month + interval '1 month')::date
        ::timestamp without time zone at time zone v_timezone;

    if v_spent >= v_budget * 0.8 then
      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link
      )
      select
        profile.id,
        'ai_budget'::public.notification_type,
        'IA usou 80% do limite mensal',
        'US$ ' || pg_catalog.to_char(v_spent, 'FM999999999999999990.00')
          || ' de US$ '
          || pg_catalog.to_char(v_budget, 'FM999999999999999990.00')
          || ' em ' || v_month_names[extract(month from v_month)::integer],
        '/painel'
      from public.profiles as profile
      where profile.role_key = 'admin'
        and profile.active;

      update public.cost_settings
      set budget_alert_month = v_month
      where id = 1;
    end if;
  exception
    when others then
      return new;
  end;

  return new;
end;
$$;

create or replace function public.record_contact_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_actor_kind public.actor_kind;
  event_actor_id uuid;
begin
  select actor.actor_kind, actor.actor_id
  into event_actor_kind, event_actor_id
  from public.activity_actor() as actor;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id,
    is_demo
  )
  values (
    new.id,
    'created',
    pg_catalog.jsonb_build_object(
      'source_type', new.source_type,
      'source_detail_id', new.source_detail_id
    ),
    event_actor_kind,
    event_actor_id,
    new.is_demo
  );

  return new;
end;
$$;

create or replace function public.record_contact_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_actor_kind public.actor_kind;
  event_actor_id uuid;
  from_stage_name text;
  to_stage_name text;
  changed_fields jsonb := '{}'::jsonb;
begin
  select actor.actor_kind, actor.actor_id
  into event_actor_kind, event_actor_id
  from public.activity_actor() as actor;

  if new.stage_id is distinct from old.stage_id then
    select stage.name
    into from_stage_name
    from public.pipeline_stages as stage
    where stage.id = old.stage_id;

    select stage.name
    into to_stage_name
    from public.pipeline_stages as stage
    where stage.id = new.stage_id;

    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id,
      is_demo
    )
    values (
      new.id,
      'stage_changed',
      pg_catalog.jsonb_build_object(
        'from_stage_id', old.stage_id,
        'to_stage_id', new.stage_id,
        'from_name', from_stage_name,
        'to_name', to_stage_name
      ),
      event_actor_kind,
      event_actor_id,
      new.is_demo
    );
  end if;

  if new.assignee_user_id is distinct from old.assignee_user_id
    or new.assignee_kind is distinct from old.assignee_kind
  then
    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id,
      is_demo
    )
    values (
      new.id,
      'assigned',
      pg_catalog.jsonb_build_object(
        'from_kind', old.assignee_kind,
        'from_user_id', old.assignee_user_id,
        'to_kind', new.assignee_kind,
        'to_user_id', new.assignee_user_id
      ),
      event_actor_kind,
      event_actor_id,
      new.is_demo
    );
  end if;

  if not old.opt_out and new.opt_out then
    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id,
      is_demo
    )
    values (
      new.id,
      'opt_out',
      pg_catalog.jsonb_build_object('opt_out', true),
      event_actor_kind,
      event_actor_id,
      new.is_demo
    );
  end if;

  if new.name is distinct from old.name then
    changed_fields := changed_fields || pg_catalog.jsonb_build_object(
      'name',
      pg_catalog.jsonb_build_object('from', old.name, 'to', new.name)
    );
  end if;

  if new.phone_e164 is distinct from old.phone_e164 then
    changed_fields := changed_fields || pg_catalog.jsonb_build_object(
      'phone_e164',
      pg_catalog.jsonb_build_object('from', old.phone_e164, 'to', new.phone_e164)
    );
  end if;

  if new.city is distinct from old.city then
    changed_fields := changed_fields || pg_catalog.jsonb_build_object(
      'city',
      pg_catalog.jsonb_build_object('from', old.city, 'to', new.city)
    );
  end if;

  if new.model_interest_id is distinct from old.model_interest_id then
    changed_fields := changed_fields || pg_catalog.jsonb_build_object(
      'model_interest_id',
      pg_catalog.jsonb_build_object(
        'from', old.model_interest_id, 'to', new.model_interest_id
      )
    );
  end if;

  if new.source_type is distinct from old.source_type then
    changed_fields := changed_fields || pg_catalog.jsonb_build_object(
      'source_type',
      pg_catalog.jsonb_build_object('from', old.source_type, 'to', new.source_type)
    );
  end if;

  if new.source_detail_id is distinct from old.source_detail_id then
    changed_fields := changed_fields || pg_catalog.jsonb_build_object(
      'source_detail_id',
      pg_catalog.jsonb_build_object(
        'from', old.source_detail_id, 'to', new.source_detail_id
      )
    );
  end if;

  if new.notes is distinct from old.notes then
    changed_fields := changed_fields || pg_catalog.jsonb_build_object(
      'notes',
      pg_catalog.jsonb_build_object('from', old.notes, 'to', new.notes)
    );
  end if;

  if new.status is distinct from old.status then
    changed_fields := changed_fields || pg_catalog.jsonb_build_object(
      'status',
      pg_catalog.jsonb_build_object('from', old.status, 'to', new.status)
    );
  end if;

  if changed_fields <> '{}'::jsonb then
    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id,
      is_demo
    )
    values (
      new.id,
      'field_changed',
      pg_catalog.jsonb_build_object('fields', changed_fields),
      event_actor_kind,
      event_actor_id,
      new.is_demo
    );
  end if;

  return new;
end;
$$;

create or replace function public.record_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_actor_kind public.actor_kind;
  event_actor_id uuid;
begin
  if new.contact_id is null then
    return new;
  end if;

  event_actor_id := auth.uid();
  event_actor_kind := case
    when event_actor_id is null then 'system'::public.actor_kind
    else 'user'::public.actor_kind
  end;

  if tg_op = 'INSERT' then
    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id,
      is_demo
    )
    values (
      new.contact_id,
      'task_created'::public.activity_type,
      pg_catalog.jsonb_build_object(
        'task_id', new.id,
        'title', new.title,
        'type', new.type,
        'due_at', new.due_at
      ),
      event_actor_kind,
      event_actor_id,
      new.is_demo
    );
  elsif old.status is distinct from new.status
    and new.status = 'done'::public.task_status
  then
    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id,
      is_demo
    )
    values (
      new.contact_id,
      'task_done'::public.activity_type,
      pg_catalog.jsonb_build_object(
        'task_id', new.id,
        'title', new.title
      ),
      event_actor_kind,
      event_actor_id,
      new.is_demo
    );
  end if;

  return new;
end;
$$;

create or replace function public.reject_demo_outbound_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.direction = 'out'::public.message_direction
    and new.status = 'queued'::public.message_status
    and exists (
      select 1
      from public.conversations as conversation
      join public.contacts as contact
        on contact.id = conversation.contact_id
      where conversation.id = new.conversation_id
        and contact.is_demo
    )
  then
    raise exception using
      errcode = 'P0001',
      message = 'demo_contact_send_blocked';
  end if;

  return new;
end;
$$;

revoke all on function public.reject_demo_outbound_message()
from public, anon, authenticated;

create trigger messages_reject_demo_outbound
before insert on public.messages
for each row
execute function public.reject_demo_outbound_message();

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb;
  new_row jsonb;
  record_row jsonb;
  row_id text;
begin
  if tg_op = 'INSERT' then
    new_row := pg_catalog.to_jsonb(new);
    if coalesce((new_row ->> 'is_demo')::boolean, false) then
      return new;
    end if;
    record_row := new_row;
  elsif tg_op = 'UPDATE' then
    old_row := pg_catalog.to_jsonb(old);
    new_row := pg_catalog.to_jsonb(new);

    if coalesce((old_row ->> 'is_demo')::boolean, false)
      or coalesce((new_row ->> 'is_demo')::boolean, false)
    then
      return new;
    end if;

    if old_row is not distinct from new_row then
      return new;
    end if;

    record_row := new_row;
  else
    old_row := pg_catalog.to_jsonb(old);
    if coalesce((old_row ->> 'is_demo')::boolean, false) then
      return old;
    end if;
    record_row := old_row;
  end if;

  row_id := coalesce(
    record_row ->> 'id',
    (record_row ->> 'role_key') || ':' || (record_row ->> 'permission_key'),
    record_row::text
  );

  insert into public.audit_log (table_name, record_id, action, old, new)
  values (
    tg_table_name,
    row_id,
    pg_catalog.lower(tg_op),
    old_row,
    new_row
  );

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

drop trigger sales_record_insert on public.sales;

create trigger sales_record_insert
after insert on public.sales
for each row
when (not new.is_demo)
execute function public.record_sale();

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.demo_data_counts()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with counts as (
    select 'contacts'::text as table_name, pg_catalog.count(*)::integer as row_count
    from public.contacts where is_demo
    union all
    select 'conversations', pg_catalog.count(*)::integer
    from public.conversations where is_demo
    union all
    select 'messages', pg_catalog.count(*)::integer
    from public.messages where is_demo
    union all
    select 'activities', pg_catalog.count(*)::integer
    from public.activities where is_demo
    union all
    select 'sales', pg_catalog.count(*)::integer
    from public.sales where is_demo
    union all
    select 'visits', pg_catalog.count(*)::integer
    from public.visits where is_demo
    union all
    select 'tasks', pg_catalog.count(*)::integer
    from public.tasks where is_demo
    union all
    select 'scheduled_messages', pg_catalog.count(*)::integer
    from public.scheduled_messages where is_demo
    union all
    select 'cadence_runs', pg_catalog.count(*)::integer
    from public.cadence_runs where is_demo
    union all
    select 'notifications', pg_catalog.count(*)::integer
    from public.notifications where is_demo
    union all
    select 'ai_usage_events', pg_catalog.count(*)::integer
    from public.ai_usage_events where is_demo
    union all
    select 'ai_turns', pg_catalog.count(*)::integer
    from public.ai_turns where is_demo
  )
  select pg_catalog.jsonb_object_agg(counts.table_name, counts.row_count)
    || pg_catalog.jsonb_build_object('total', coalesce(pg_catalog.sum(counts.row_count), 0))
  from counts
$$;

revoke all on function private.demo_data_counts()
from public, anon, authenticated;
grant execute on function private.demo_data_counts()
to service_role;

create or replace function private.require_demo_admin()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.current_role_key() is distinct from 'admin' then
    raise exception using
      errcode = '42501',
      message = 'demo_admin_only';
  end if;
end;
$$;

revoke all on function private.require_demo_admin()
from public, anon, authenticated;
grant execute on function private.require_demo_admin()
to authenticated, service_role;

create or replace function public.demo_data_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_demo_admin();
  return private.demo_data_counts();
end;
$$;

revoke all on function public.demo_data_counts()
from public, anon, authenticated;
grant execute on function public.demo_data_counts()
to authenticated;

create or replace function public.remove_demo_data()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed_counts jsonb;
begin
  perform private.require_demo_admin();
  removed_counts := private.demo_data_counts();

  delete from public.ai_usage_events where is_demo;
  delete from public.ai_turns where is_demo;
  delete from public.notifications where is_demo;
  delete from public.scheduled_messages where is_demo;
  delete from public.tasks where is_demo;
  delete from public.visits where is_demo;
  delete from public.cadence_runs where is_demo;
  delete from public.activities where is_demo;
  delete from public.sales where is_demo;
  delete from public.messages where is_demo;
  delete from public.conversations where is_demo;
  delete from public.contacts where is_demo;

  insert into public.audit_log (table_name, record_id, action, old, new)
  values ('demo_data', 'demo_data', 'demo_data_removed', removed_counts, null);

  return removed_counts;
end;
$$;

revoke all on function public.remove_demo_data()
from public, anon, authenticated;
grant execute on function public.remove_demo_data()
to authenticated;

create or replace function public.seed_demo_data(
  p_now timestamptz default pg_catalog.now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_counts jsonb;
  all_stage_ids uuid[];
  progress_stage_ids uuid[];
  product_ids uuid[];
  variant_ids uuid[];
  variant_product_ids uuid[];
  source_ids uuid[];
  source_types public.source_type[];
  profile_ids uuid[];
  lost_reason_ids uuid[];
  channel_id uuid;
  won_stage_id uuid;
  lost_stage_id uuid;
  first_stage_id uuid;
  store_timezone text;
  local_today date;
  first_name text;
  last_name text;
  assigned_profile uuid;
  visit_ordinal integer;
begin
  if public.current_deployment_environment() <> 'staging' then
    raise exception using
      errcode = 'P0001',
      message = 'demo_seed_staging_only';
  end if;

  existing_counts := private.demo_data_counts();
  if (existing_counts ->> 'total')::integer > 0 then
    raise exception using
      errcode = 'P0001',
      message = 'demo_data_already_seeded';
  end if;

  if p_now is null then
    raise exception using
      errcode = '22023',
      message = 'demo_seed_now_required';
  end if;

  select pg_catalog.array_agg(stage.id order by stage.position, stage.id)
  into all_stage_ids
  from public.pipeline_stages as stage;

  select pg_catalog.array_agg(stage.id order by stage.position, stage.id)
  into progress_stage_ids
  from public.pipeline_stages as stage
  where stage.system_kind is distinct from 'won'::public.stage_system_kind
    and stage.system_kind is distinct from 'lost'::public.stage_system_kind;

  select stage.id
  into won_stage_id
  from public.pipeline_stages as stage
  where stage.system_kind = 'won'::public.stage_system_kind;

  select stage.id
  into lost_stage_id
  from public.pipeline_stages as stage
  where stage.system_kind = 'lost'::public.stage_system_kind;

  if won_stage_id is null or lost_stage_id is null
    or coalesce(pg_catalog.cardinality(all_stage_ids), 0) = 0
  then
    raise exception using
      errcode = 'P0001',
      message = 'demo_seed_pipeline_stages_missing';
  end if;

  select pg_catalog.array_agg(product.id order by product.position, product.id)
  into product_ids
  from public.products as product
  where product.active;

  select
    pg_catalog.array_agg(variant.id order by product.id, variant.id),
    pg_catalog.array_agg(product.id order by product.id, variant.id)
  into variant_ids, variant_product_ids
  from public.product_variants as variant
  join public.products as product
    on product.id = variant.product_id
  where product.active;

  select
    pg_catalog.array_agg(source.id order by source.source_type, source.label, source.id),
    pg_catalog.array_agg(source.source_type order by source.source_type, source.label, source.id)
  into source_ids, source_types
  from public.source_details as source
  where source.active;

  select pg_catalog.array_agg(profile.id order by
    case profile.role_key when 'seller' then 0 else 1 end,
    profile.created_at,
    profile.id
  )
  into profile_ids
  from public.profiles as profile
  where profile.active
    and profile.role_key in ('seller', 'admin');

  select pg_catalog.array_agg(reason.id order by reason.position, reason.id)
  into lost_reason_ids
  from public.lost_reasons as reason
  where reason.active;

  select channel.id
  into channel_id
  from public.channels as channel
  order by channel.created_at, channel.id
  limit 1;

  select coalesce(settings.timezone, 'America/Sao_Paulo')
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;
  store_timezone := coalesce(store_timezone, 'America/Sao_Paulo');
  local_today := (p_now at time zone store_timezone)::date;

  if channel_id is null then
    raise exception using
      errcode = 'P0001',
      message = 'demo_seed_channel_missing';
  end if;

  if coalesce(pg_catalog.cardinality(lost_reason_ids), 0) = 0 then
    raise exception using
      errcode = 'P0001',
      message = 'demo_seed_lost_reasons_missing';
  end if;

  perform pg_catalog.set_config('app.demo_seed', 'on', true);
  perform pg_catalog.set_config('app.message_import', 'on', true);

  drop table if exists pg_temp.demo_seed_contacts;
  create temporary table demo_seed_contacts (
    ordinal integer primary key,
    id uuid not null unique,
    name text not null,
    phone_e164 text not null,
    created_at timestamptz not null,
    stage_id uuid not null,
    stage_kind public.stage_system_kind,
    status public.contact_status not null,
    assignee_id uuid,
    source_detail_id uuid,
    source_type public.source_type,
    model_interest_id uuid,
    lost_reason_id uuid,
    recovery_date date
  ) on commit drop;

  insert into pg_temp.demo_seed_contacts (
    ordinal,
    id,
    name,
    phone_e164,
    created_at,
    stage_id,
    stage_kind,
    status,
    assignee_id,
    source_detail_id,
    source_type,
    model_interest_id,
    lost_reason_id,
    recovery_date
  )
  select
    seed.ordinal,
    (
      'd3000000-0000-4000-8000-' ||
      pg_catalog.lpad(seed.ordinal::text, 12, '0')
    )::uuid,
    pg_catalog.format('%s Demo %s', first_names.names[seed.ordinal], last_names.names[((seed.ordinal - 1) % 40) + 1]),
    '+55629000000' || pg_catalog.lpad(seed.ordinal::text, 2, '0'),
    p_now - interval '1 day'
      - (interval '29 days' * (40 - seed.ordinal)::double precision / 39.0),
    case
      when seed.ordinal <= 8 then won_stage_id
      when seed.ordinal <= 16 then lost_stage_id
      else coalesce(
        progress_stage_ids[((seed.ordinal - 17) % greatest(
          pg_catalog.cardinality(progress_stage_ids), 1
        )) + 1],
        all_stage_ids[((seed.ordinal - 1) % pg_catalog.cardinality(all_stage_ids)) + 1]
      )
    end,
    case
      when seed.ordinal <= 8 then 'won'::public.stage_system_kind
      when seed.ordinal <= 16 then 'lost'::public.stage_system_kind
      else (
        select stage.system_kind
        from public.pipeline_stages as stage
        where stage.id = coalesce(
          progress_stage_ids[((seed.ordinal - 17) % greatest(
            pg_catalog.cardinality(progress_stage_ids), 1
          )) + 1],
          all_stage_ids[((seed.ordinal - 1) % pg_catalog.cardinality(all_stage_ids)) + 1]
        )
      )
    end,
    case
      when seed.ordinal <= 8 then 'customer'::public.contact_status
      else 'lead'::public.contact_status
    end,
    case
      when pg_catalog.cardinality(profile_ids) > 0
        then profile_ids[((seed.ordinal - 1) % pg_catalog.cardinality(profile_ids)) + 1]
      else null
    end,
    case
      when pg_catalog.cardinality(source_ids) > 0
        then source_ids[((seed.ordinal - 1) % pg_catalog.cardinality(source_ids)) + 1]
      else null
    end,
    case
      when pg_catalog.cardinality(source_types) > 0
        then source_types[((seed.ordinal - 1) % pg_catalog.cardinality(source_types)) + 1]
      else null
    end,
    case
      when pg_catalog.cardinality(product_ids) > 0
        then product_ids[((seed.ordinal - 1) % pg_catalog.cardinality(product_ids)) + 1]
      else null
    end,
    case
      when seed.ordinal between 9 and 16
        then lost_reason_ids[((seed.ordinal - 9) % pg_catalog.cardinality(lost_reason_ids)) + 1]
      else null
    end,
    case
      when seed.ordinal between 9 and 16
        then local_today - ((seed.ordinal - 9) % 8)
      else null
    end
  from pg_catalog.generate_series(1, 40) as seed(ordinal)
  cross join (
    select array[
      'Ana', 'Bruno', 'Camila', 'Daniel', 'Eduarda', 'Felipe', 'Gabriela', 'Henrique',
      'Isabela', 'João', 'Karina', 'Lucas', 'Mariana', 'Nicolas', 'Olivia', 'Pedro',
      'Quitéria', 'Rafael', 'Sofia', 'Thiago', 'Ursula', 'Vitor', 'Wesley', 'Yasmin',
      'André', 'Bianca', 'Caio', 'Débora', 'Enzo', 'Fernanda', 'Gustavo', 'Helena',
      'Igor', 'Juliana', 'Leonardo', 'Manuela', 'Otávio', 'Paula', 'Renato', 'Vitória'
    ]::text[] as names
  ) as first_names
  cross join (
    select array[
      'Souza', 'Lima', 'Oliveira', 'Santos', 'Costa', 'Pereira', 'Almeida', 'Rodrigues',
      'Ferreira', 'Gomes', 'Ribeiro', 'Carvalho', 'Mendes', 'Barbosa', 'Cardoso',
      'Teixeira', 'Nunes', 'Araújo', 'Martins', 'Rocha', 'Dias', 'Freitas', 'Moreira',
      'Cavalcante', 'Correia', 'Moura', 'Nascimento', 'Vieira', 'Campos', 'Monteiro',
      'Rezende', 'Castro', 'Ramos', 'Borges', 'Farias', 'Batista', 'Duarte', 'Azevedo',
      'Melo', 'Fernandes'
    ]::text[] as names
  ) as last_names;

  insert into public.contacts (
    id,
    name,
    phone_e164,
    city,
    status,
    stage_id,
    stage_entered_at,
    assignee_kind,
    assignee_user_id,
    source_type,
    source_detail_id,
    model_interest_id,
    lost_reason_id,
    lost_at,
    recovery_date,
    created_at,
    updated_at,
    is_demo
  )
  select
    seed.id,
    seed.name,
    seed.phone_e164,
    case
      when seed.ordinal % 10 < 6 then 'Goiânia'
      when seed.ordinal % 10 < 8 then 'Aparecida de Goiânia'
      when seed.ordinal % 10 = 8 then 'Anápolis'
      else 'Trindade'
    end,
    seed.status,
    seed.stage_id,
    seed.created_at + interval '1 day',
    case when seed.assignee_id is null then 'none'::public.assignee_kind
      else 'user'::public.assignee_kind
    end,
    seed.assignee_id,
    seed.source_type,
    seed.source_detail_id,
    seed.model_interest_id,
    seed.lost_reason_id,
    case when seed.ordinal between 9 and 16
      then seed.created_at + interval '12 days'
      else null
    end,
    seed.recovery_date,
    seed.created_at,
    seed.created_at,
    true
  from pg_temp.demo_seed_contacts as seed;

  insert into public.conversations (
    id,
    channel_id,
    contact_id,
    inbox,
    created_at,
    updated_at,
    is_demo
  )
  select
    (
      'd3000000-0000-4000-9000-' ||
      pg_catalog.lpad(seed.ordinal::text, 12, '0')
    )::uuid,
    channel_id,
    seed.id,
    'sales'::public.inbox_kind,
    seed.created_at,
    seed.created_at,
    true
  from pg_temp.demo_seed_contacts as seed;

  insert into public.messages (
    id,
    conversation_id,
    channel_id,
    direction,
    sender_kind,
    type,
    body,
    provider_message_id,
    status,
    wa_timestamp,
    created_at,
    updated_at,
    is_demo
  )
  select
    (
      'd3000000-0000-4000-a000-' ||
      pg_catalog.lpad(seed.ordinal::text, 6, '0') ||
      pg_catalog.lpad(message.ordinal::text, 6, '0')
    )::uuid,
    (
      'd3000000-0000-4000-9000-' ||
      pg_catalog.lpad(seed.ordinal::text, 12, '0')
    )::uuid,
    channel_id,
    case when message.ordinal % 2 = 1
      then 'in'::public.message_direction
      else 'out'::public.message_direction
    end,
    case when message.ordinal % 2 = 1
      then 'contact'::public.sender_kind
      else 'ai'::public.sender_kind
    end,
    'text'::public.message_type,
    case when message.ordinal % 2 = 1
      then pg_catalog.format('Olá! Tenho interesse em conhecer a opção %s.', seed.ordinal)
      else 'Olá! Posso ajudar com informações e combinar uma visita.'
    end,
    pg_catalog.format('DEMO-%s-%s', seed.ordinal, message.ordinal),
    case
      when message.ordinal % 2 = 1 then 'received'::public.message_status
      when message.ordinal % 4 = 0 then 'delivered'::public.message_status
      else 'read'::public.message_status
    end,
    seed.created_at
      + (message.ordinal * interval '2 hours')
      + case when message.ordinal % 2 = 0
          then ((seed.ordinal % 6) * interval '10 minutes')
          else interval '0'
        end,
    seed.created_at
      + (message.ordinal * interval '2 hours')
      + case when message.ordinal % 2 = 0
          then ((seed.ordinal % 6) * interval '10 minutes')
          else interval '0'
        end,
    seed.created_at
      + (message.ordinal * interval '2 hours')
      + case when message.ordinal % 2 = 0
          then ((seed.ordinal % 6) * interval '10 minutes')
          else interval '0'
        end,
    true
  from pg_temp.demo_seed_contacts as seed
  cross join lateral pg_catalog.generate_series(
    1,
    3 + ((seed.ordinal - 1) % 6)
  ) as message(ordinal);

  if pg_catalog.cardinality(variant_ids) > 0 then
    insert into public.sales (
      id,
      contact_id,
      product_id,
      variant_id,
      value,
      seller_id,
      payment_method,
      sold_at,
      created_at,
      updated_at,
      is_demo
    )
    select
      (
        'd3000000-0000-4000-b000-' ||
        pg_catalog.lpad(seed.ordinal::text, 12, '0')
      )::uuid,
      seed.id,
      variant_product_ids[((seed.ordinal - 1) % pg_catalog.cardinality(variant_ids)) + 1],
      variant_ids[((seed.ordinal - 1) % pg_catalog.cardinality(variant_ids)) + 1],
      (7500 + (seed.ordinal * 125))::numeric(12, 2),
      seed.assignee_id,
      'pix'::public.sale_payment_method,
      seed.created_at + interval '20 days',
      seed.created_at + interval '20 days',
      seed.created_at + interval '20 days',
      true
    from pg_temp.demo_seed_contacts as seed
    where seed.ordinal between 1 and 8;
  end if;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id,
    created_at,
    is_demo
  )
  select
    seed.id,
    'stage_changed'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'from_stage_id', first_stage_id,
      'to_stage_id', seed.stage_id,
      'from_name', 'Novo lead',
      'to_name', stage.name
    ),
    'system'::public.actor_kind,
    null,
    seed.created_at + interval '1 day',
    true
  from pg_temp.demo_seed_contacts as seed
  join public.pipeline_stages as stage
    on stage.id = seed.stage_id
  where seed.stage_id is distinct from first_stage_id;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id,
    created_at,
    is_demo
  )
  select
    seed.id,
    'won'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'sale_id', (
        'd3000000-0000-4000-b000-' ||
        pg_catalog.lpad(seed.ordinal::text, 12, '0')
      )::uuid,
      'value', (7500 + (seed.ordinal * 125))::numeric(12, 2)
    ),
    'system'::public.actor_kind,
    null,
    seed.created_at + interval '20 days',
    true
  from pg_temp.demo_seed_contacts as seed
  where seed.ordinal between 1 and 8;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id,
    created_at,
    is_demo
  )
  select
    seed.id,
    'lost'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'reason_id', seed.lost_reason_id,
      'recovery_date', seed.recovery_date
    ),
    'system'::public.actor_kind,
    null,
    seed.created_at + interval '12 days',
    true
  from pg_temp.demo_seed_contacts as seed
  where seed.ordinal between 9 and 16;

  if pg_catalog.cardinality(profile_ids) > 0 then
    with open_days as (
      select
        (local_today + day_offset.day) as visit_date,
        opening.opens_at,
        opening.closes_at,
        pg_catalog.row_number() over (order by day_offset.day) as ordinal
      from pg_catalog.generate_series(1, 7) as day_offset(day)
      join public.opening_hours as opening
        on opening.weekday = extract(
          dow from local_today + day_offset.day
        )::smallint
      where not opening.closed
    )
    insert into public.visits (
      id,
      contact_id,
      seller_id,
      starts_at,
      duration_min,
      status,
      created_by_kind,
      created_by,
      created_at,
      updated_at,
      is_demo
    )
    select
      (
        'd3000000-0000-4000-c000-' ||
        pg_catalog.lpad((20 + open_days.ordinal)::text, 12, '0')
      )::uuid,
      seed.id,
      profile_ids[1],
      (
        open_days.visit_date
        + open_days.opens_at
        + (open_days.closes_at - open_days.opens_at) / 2
      ) at time zone store_timezone,
      30,
      'scheduled'::public.visit_status,
      'user'::public.visit_created_by_kind,
      profile_ids[1],
      p_now,
      p_now,
      true
    from open_days
    join pg_temp.demo_seed_contacts as seed
      on seed.ordinal = 20 + open_days.ordinal
    where open_days.ordinal <= 3;

    with open_days as (
      select
        (local_today - day_offset.day) as visit_date,
        opening.opens_at,
        opening.closes_at,
        pg_catalog.row_number() over (order by day_offset.day) as ordinal
      from pg_catalog.generate_series(1, 30) as day_offset(day)
      join public.opening_hours as opening
        on opening.weekday = extract(
          dow from local_today - day_offset.day
        )::smallint
      where not opening.closed
    )
    insert into public.visits (
      id,
      contact_id,
      seller_id,
      starts_at,
      duration_min,
      status,
      created_by_kind,
      created_by,
      created_at,
      updated_at,
      is_demo
    )
    select
      (
        'd3000000-0000-4000-c000-' ||
        pg_catalog.lpad((open_days.ordinal + 3)::text, 12, '0')
      )::uuid,
      seed.id,
      profile_ids[1],
      (
        open_days.visit_date
        + open_days.opens_at
        + (open_days.closes_at - open_days.opens_at) / 2
      ) at time zone store_timezone,
      30,
      case open_days.ordinal % 4
        when 0 then 'no_show'::public.visit_status
        when 1 then 'attended'::public.visit_status
        when 2 then 'cancelled'::public.visit_status
        else 'attended'::public.visit_status
      end,
      'user'::public.visit_created_by_kind,
      profile_ids[1],
      p_now - (open_days.ordinal * interval '1 day'),
      p_now - (open_days.ordinal * interval '1 day'),
      true
    from open_days
    join pg_temp.demo_seed_contacts as seed
      on seed.ordinal = 20 + open_days.ordinal
    where open_days.ordinal <= 8;
  end if;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id,
    created_at,
    is_demo
  )
  select
    visit.contact_id,
    case visit.status
      when 'scheduled'::public.visit_status then 'visit_scheduled'::public.activity_type
      when 'attended'::public.visit_status then 'visit_attended'::public.activity_type
      when 'no_show'::public.visit_status then 'visit_no_show'::public.activity_type
      else 'visit_cancelled'::public.activity_type
    end,
    pg_catalog.jsonb_build_object('visit_id', visit.id),
    'system'::public.actor_kind,
    null,
    visit.starts_at,
    true
  from public.visits as visit
  where visit.is_demo;

  if pg_catalog.cardinality(profile_ids) > 0 then
    insert into public.tasks (
      id,
      title,
      type,
      contact_id,
      assignee_id,
      due_at,
      priority,
      status,
      origin,
      completed_at,
      created_at,
      updated_at,
      is_demo
    )
    select
      (
        'd3000000-0000-4000-d000-' ||
        pg_catalog.lpad(seed.ordinal::text, 12, '0')
      )::uuid,
      case
        when seed.ordinal between 17 and 20 then 'Retorno atrasado'
        when seed.ordinal between 21 and 24 then 'Contato de hoje'
        when seed.ordinal between 25 and 28 then 'Próximo contato'
        else 'Atendimento concluído'
      end,
      case seed.ordinal % 4
        when 0 then 'call'::public.task_type
        when 1 then 'whatsapp'::public.task_type
        when 2 then 'visit'::public.task_type
        else 'other'::public.task_type
      end,
      seed.id,
      profile_ids[((seed.ordinal - 1) % pg_catalog.cardinality(profile_ids)) + 1],
      case
        when seed.ordinal between 17 and 20
          then p_now - ((seed.ordinal - 16) * interval '1 day')
        when seed.ordinal between 21 and 24
          then local_today::timestamp at time zone store_timezone
        else p_now + ((seed.ordinal - 24) * interval '1 day')
      end,
      'normal'::public.task_priority,
      case when seed.ordinal between 29 and 32
        then 'done'::public.task_status
        else 'open'::public.task_status
      end,
      'manual'::public.task_origin,
      case when seed.ordinal between 29 and 32 then p_now else null end,
      seed.created_at,
      seed.created_at,
      true
    from pg_temp.demo_seed_contacts as seed
    where seed.ordinal between 17 and 32;
  end if;

  insert into public.cadence_runs (
    id,
    contact_id,
    anchor_at,
    status,
    last_step,
    total_steps,
    lost_at,
    created_at,
    updated_at,
    is_demo
  )
  select
    (
      'd3000000-0000-4000-e000-' ||
      pg_catalog.lpad(seed.ordinal::text, 12, '0')
    )::uuid,
    seed.id,
    seed.created_at + interval '10 days',
    case
      when seed.stage_kind in (
        'negotiating'::public.stage_system_kind,
        'attended'::public.stage_system_kind
      ) then 'active'::public.cadence_run_status
      else 'completed'::public.cadence_run_status
    end,
    case when seed.stage_kind in (
      'negotiating'::public.stage_system_kind,
      'attended'::public.stage_system_kind
    ) then 1 else 3 end,
    3,
    case when seed.stage_kind = 'lost'::public.stage_system_kind then seed.created_at else null end,
    seed.created_at + interval '10 days',
    seed.created_at + interval '10 days',
    true
  from pg_temp.demo_seed_contacts as seed
  where seed.ordinal between 17 and 24;

  insert into public.ai_usage_events (
    created_at,
    purpose,
    mode,
    model,
    input_tokens,
    cached_input_tokens,
    output_tokens,
    audio_seconds,
    cost_usd,
    price_version,
    conversation_id,
    ai_turn_id,
    user_id,
    latency_ms,
    error,
    is_demo
  )
  select
    p_now - (interval '30 days' * (40 - seed.ordinal)::double precision / 39.0),
    case seed.ordinal % 4
      when 0 then 'transcription_on_demand'::public.ai_usage_purpose
      when 1 then 'reply'::public.ai_usage_purpose
      when 2 then 'transcription_auto'::public.ai_usage_purpose
      else 'test_reply'::public.ai_usage_purpose
    end,
    case when seed.ordinal % 4 = 3
      then 'test'::public.ai_mode
      else 'live'::public.ai_mode
    end,
    'gpt-4.1-mini',
    1200 + seed.ordinal,
    0,
    240 + seed.ordinal,
    case when seed.ordinal % 4 in (0, 2) then 8.5 else null end,
    0.300000::numeric(12, 6),
    'demo-v1',
    (
      'd3000000-0000-4000-9000-' ||
      pg_catalog.lpad(seed.ordinal::text, 12, '0')
    )::uuid,
    null,
    seed.assignee_id,
    700 + (seed.ordinal * 13),
    null,
    true
  from pg_temp.demo_seed_contacts as seed;

  perform pg_catalog.set_config('app.demo_seed', 'off', true);
  perform pg_catalog.set_config('app.message_import', 'off', true);

  return private.demo_data_counts();
end;
$$;

revoke all on function public.seed_demo_data(timestamptz)
from public, anon, authenticated;
grant execute on function public.seed_demo_data(timestamptz)
to service_role;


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
        and contact.is_demo = false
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
        and contact.is_demo = false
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
        and contact.is_demo = false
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
        and contact.is_demo = false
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
    join public.contacts as contact
      on contact.id = run.contact_id
    where contact.is_demo = false
      and run.status = 'active'::public.cadence_run_status
    order by run.contact_id
  loop
    select contact.*
    into contact_record
    from public.contacts as contact
    where contact.id = target_contact_id
      and contact.is_demo = false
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

create or replace function public.process_recovery(
  p_now timestamptz default pg_catalog.now()
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  global_enabled boolean;
  store_timezone text;
  local_today date;
  m10_record public.automation_messages%rowtype;
  m10_at time;
  target_contact_id uuid;
  contact_record public.contacts%rowtype;
  reason_kind public.lost_reason_kind;
  reason_label text;
  task_title text;
  task_due_at timestamptz;
  affected_rows integer;
  result_created integer := 0;
begin
  select settings.automations_enabled
  into global_enabled
  from public.app_settings as settings
  where settings.id = 1;

  if not coalesce(global_enabled, true) then
    return pg_catalog.jsonb_build_object('recovery_created', 0);
  end if;

  select message.*
  into m10_record
  from public.automation_messages as message
  where message.code = 'M10'::public.automation_code;

  if not found or not coalesce(m10_record.enabled, false) then
    return pg_catalog.jsonb_build_object('recovery_created', 0);
  end if;

  select coalesce(settings.timezone, 'America/Sao_Paulo')
  into store_timezone
  from public.store_settings as settings
  where settings.id = 1;
  store_timezone := coalesce(store_timezone, 'America/Sao_Paulo');
  local_today := (p_now at time zone store_timezone)::date;
  m10_at := (m10_record.timing ->> 'at')::time;

  for target_contact_id in
    select contact.id
    from public.contacts as contact
    join public.pipeline_stages as stage
      on stage.id = contact.stage_id
    join public.profiles as assignee
      on assignee.id = contact.assignee_user_id
    where stage.system_kind = 'lost'::public.stage_system_kind
      and contact.recovery_date between local_today - 7 and local_today
      and contact.assignee_kind = 'user'::public.assignee_kind
      and assignee.active
      and not contact.opt_out
      and not contact.automations_paused
      and contact.is_demo = false
    order by contact.recovery_date, contact.id
  loop
    select contact.*
    into contact_record
    from public.contacts as contact
    where contact.id = target_contact_id
      and contact.is_demo = false
    for update skip locked;

    if not found then
      continue;
    end if;

    if contact_record.recovery_date is null
      or contact_record.recovery_date < local_today - 7
      or contact_record.recovery_date > local_today
      or contact_record.assignee_kind <> 'user'::public.assignee_kind
      or contact_record.assignee_user_id is null
      or contact_record.opt_out
      or contact_record.automations_paused
      or contact_record.is_demo
      or not exists (
        select 1
        from public.pipeline_stages as stage
        where stage.id = contact_record.stage_id
          and stage.system_kind = 'lost'::public.stage_system_kind
      )
      or not exists (
        select 1
        from public.profiles as assignee
        where assignee.id = contact_record.assignee_user_id
          and assignee.active
      )
    then
      continue;
    end if;

    select reason.system_kind, reason.label
    into reason_kind, reason_label
    from public.lost_reasons as reason
    where reason.id = contact_record.lost_reason_id;

    task_title := case reason_kind
      when 'price'::public.lost_reason_kind
        then 'Retomar contato perdido por preço'
      when 'payment'::public.lost_reason_kind
        then 'Retomar contato perdido por forma de pagamento'
      when 'stopped_responding'::public.lost_reason_kind
        then 'Retomar contato que parou de responder'
      when 'just_browsing'::public.lost_reason_kind
        then 'Retomar contato que só estava pesquisando'
      else
        'Retomar contato perdido (' || coalesce(reason_label, 'Outro') || ')'
    end;

    task_due_at :=
      (contact_record.recovery_date::timestamp + m10_at)
      at time zone store_timezone;

    insert into public.tasks (
      title,
      type,
      contact_id,
      assignee_id,
      due_at,
      priority,
      suggested_message,
      origin,
      dedupe_key
    )
    values (
      task_title,
      'whatsapp'::public.task_type,
      contact_record.id,
      contact_record.assignee_user_id,
      task_due_at,
      'normal'::public.task_priority,
      m10_record.template,
      'recovery'::public.task_origin,
      'recovery:' || contact_record.id::text || ':'
        || contact_record.recovery_date::text
    )
    on conflict (dedupe_key) do nothing;

    get diagnostics affected_rows = row_count;
    result_created := result_created + affected_rows;
  end loop;

  return pg_catalog.jsonb_build_object(
    'recovery_created',
    result_created
  );
end;
$$;

create or replace function public.process_back_in_stock(
  p_variant_id uuid,
  p_job_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  global_enabled boolean;
  m11_record public.automation_messages%rowtype;
  variant_record public.product_variants%rowtype;
  product_record public.products%rowtype;
  variant_label text;
  suggested_message text;
  run_at timestamptz := pg_catalog.now();
  locked_contact_ids uuid[] := '{}'::uuid[];
  unassigned_count integer := 0;
  created_tasks integer := 0;
  created_notifications integer := 0;
  assigned_notifications integer := 0;
  manager_notifications integer := 0;
begin
  select settings.automations_enabled
  into global_enabled
  from public.app_settings as settings
  where settings.id = 1;

  if not coalesce(global_enabled, true) then
    return pg_catalog.jsonb_build_object(
      'tasks_created', 0,
      'notifications_created', 0,
      'unassigned_contacts', 0
    );
  end if;

  select message.*
  into m11_record
  from public.automation_messages as message
  where message.code = 'M11'::public.automation_code;

  if not found or not coalesce(m11_record.enabled, false) then
    return pg_catalog.jsonb_build_object(
      'tasks_created', 0,
      'notifications_created', 0,
      'unassigned_contacts', 0
    );
  end if;

  with locked as (
    select contact.id
    from public.contacts as contact
    join public.pipeline_stages as stage
      on stage.id = contact.stage_id
    where stage.system_kind = 'lost'::public.stage_system_kind
      and contact.lost_back_in_stock_alert
      and contact.lost_variant_id = p_variant_id
      and not contact.opt_out
      and not contact.automations_paused
      and contact.is_demo = false
    order by contact.id
    for update of contact
  )
  select coalesce(
    pg_catalog.array_agg(locked.id order by locked.id),
    '{}'::uuid[]
  )
  into locked_contact_ids
  from locked;

  select variant.*
  into variant_record
  from public.product_variants as variant
  where variant.id = p_variant_id
  for share;

  if not found or variant_record.quantity <= 0 then
    return pg_catalog.jsonb_build_object(
      'tasks_created', 0,
      'notifications_created', 0,
      'unassigned_contacts', 0
    );
  end if;

  select product.*
  into product_record
  from public.products as product
  where product.id = variant_record.product_id;

  if not found then
    return pg_catalog.jsonb_build_object(
      'tasks_created', 0,
      'notifications_created', 0,
      'unassigned_contacts', 0
    );
  end if;

  variant_label := pg_catalog.concat_ws(
    ' ',
    product_record.model,
    product_record.version,
    variant_record.color
  );
  suggested_message := pg_catalog.replace(
    m11_record.template,
    '{model}',
    variant_label
  );

  select pg_catalog.count(*)::integer
  into unassigned_count
  from public.contacts as contact
  join public.pipeline_stages as stage
    on stage.id = contact.stage_id
  where stage.system_kind = 'lost'::public.stage_system_kind
    and contact.lost_back_in_stock_alert
    and contact.lost_variant_id = p_variant_id
    and not contact.opt_out
    and not contact.automations_paused
    and contact.id = any(locked_contact_ids)
    and contact.is_demo = false
    and (
      contact.assignee_kind <> 'user'::public.assignee_kind
      or contact.assignee_user_id is null
      or not exists (
        select 1
        from public.profiles as assignee
        where assignee.id = contact.assignee_user_id
          and assignee.active
      )
    )
    and not exists (
      select 1
      from public.tasks as task
      where task.contact_id = contact.id
        and task.variant_id = p_variant_id
        and task.origin = 'back_in_stock'::public.task_origin
        and task.status = 'open'::public.task_status
    );

  with eligible as (
    select contact.id as contact_id, contact.assignee_user_id as assignee_id
    from public.contacts as contact
    join public.pipeline_stages as stage
      on stage.id = contact.stage_id
    join public.profiles as assignee
      on assignee.id = contact.assignee_user_id
    where stage.system_kind = 'lost'::public.stage_system_kind
      and contact.lost_back_in_stock_alert
      and contact.lost_variant_id = p_variant_id
      and not contact.opt_out
      and not contact.automations_paused
      and contact.id = any(locked_contact_ids)
    and contact.is_demo = false
      and contact.assignee_kind = 'user'::public.assignee_kind
      and assignee.active
      and not exists (
        select 1
        from public.tasks as task
        where task.contact_id = contact.id
          and task.variant_id = p_variant_id
          and task.origin = 'back_in_stock'::public.task_origin
          and task.status = 'open'::public.task_status
    )
    order by contact.id
  ),
  inserted_tasks as (
    insert into public.tasks (
      title,
      type,
      contact_id,
      assignee_id,
      due_at,
      priority,
      suggested_message,
      origin,
      variant_id,
      dedupe_key
    )
    select
      variant_label || ' voltou ao estoque',
      'whatsapp'::public.task_type,
      eligible.contact_id,
      eligible.assignee_id,
      run_at,
      'high'::public.task_priority,
      suggested_message,
      'back_in_stock'::public.task_origin,
      p_variant_id,
      'back_in_stock:' || p_job_id::text || ':' || eligible.contact_id::text
    from eligible
    on conflict (dedupe_key) do nothing
    returning id, assignee_id
  ),
  grouped_tasks as (
    select
      inserted_tasks.assignee_id,
      pg_catalog.count(*)::integer as task_count,
      (pg_catalog.array_agg(inserted_tasks.id order by inserted_tasks.id))[1]
        as first_task_id
    from inserted_tasks
    group by inserted_tasks.assignee_id
  ),
  inserted_assignee_notifications as (
    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link
    )
    select
      grouped_tasks.assignee_id,
      'back_in_stock'::public.notification_type,
      variant_label || ' voltou ao estoque',
      'Avisar ' || grouped_tasks.task_count::text
        || ' cliente(s) perdido(s) por modelo ou cor indisponível',
      '/tarefas?tarefa=' || grouped_tasks.first_task_id::text
    from grouped_tasks
    returning id
  )
  select
    (select pg_catalog.count(*)::integer from inserted_tasks),
    (select pg_catalog.count(*)::integer
     from inserted_assignee_notifications)
  into created_tasks, assigned_notifications;

  if unassigned_count > 0 then
    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link
    )
    select
      profile.id,
      'back_in_stock'::public.notification_type,
      variant_label || ' voltou ao estoque',
      unassigned_count::text || ' cliente(s) sem responsável esperando',
      '/contatos'
    from public.profiles as profile
    where profile.active
      and profile.role_key in ('manager', 'admin');

    get diagnostics manager_notifications = row_count;
  end if;

  created_notifications := assigned_notifications + manager_notifications;

  return pg_catalog.jsonb_build_object(
    'tasks_created', created_tasks,
    'notifications_created', created_notifications,
    'unassigned_contacts', unassigned_count
  );
end;
$$;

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
      and not exists (
        select 1
        from public.conversations as conversation
        join public.contacts as contact
          on contact.id = conversation.contact_id
        where conversation.id = message.conversation_id
          and contact.is_demo
      )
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
