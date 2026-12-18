alter table public.tasks
add column variant_id uuid
references public.product_variants (id)
on delete set null;

create index tasks_open_variant_assignee_idx
on public.tasks (variant_id, assignee_id)
where status = 'open'::public.task_status;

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
    'M10',
    'Retomada de perdido',
    true,
    'Oi, {name}! Aqui é da {store_name}. Faz um tempo que conversamos sobre a {model}. Ainda está procurando? Se quiser, te passo as condições de hoje.',
    '{"at":"10:00"}'::jsonb,
    'assisted'
  ),
  (
    'M11',
    'Volta ao estoque',
    true,
    'Oi, {name}! Boa notícia: a {model} que você queria chegou na {store_name}. Quer que eu separe uma para você ver?',
    '{}'::jsonb,
    'assisted'
  )
on conflict (code) do nothing;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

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
) rename to update_automation_message_legacy;

revoke all on function private.update_automation_message_legacy(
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
declare
  message_record public.automation_messages%rowtype;
begin
  if p_code is null
    or p_code not in (
      'M10'::public.automation_code,
      'M11'::public.automation_code
    )
  then
    perform private.update_automation_message_legacy(
      p_code,
      p_enabled,
      p_template,
      p_timing
    );
    return;
  end if;

  if not public.has_permission('templates.edit') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to edit automation messages';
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

  if p_code = 'M10'::public.automation_code then
    if pg_catalog.jsonb_typeof(p_timing) is distinct from 'object'
      or p_timing - 'at' <> '{}'::jsonb
      or p_timing ->> 'at' is null
      or p_timing ->> 'at'
        !~ '^((0[89]|1[0-7]):(00|30)|18:00)$'
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid M10 timing';
    end if;
  elsif p_timing is distinct from '{}'::jsonb then
    raise exception using
      errcode = '22023',
      message = 'Invalid M11 timing';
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

  update public.automation_messages
  set enabled = p_enabled,
      template = p_template,
      timing = p_timing,
      updated_by = auth.uid()
  where code = p_code;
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
    order by contact.recovery_date, contact.id
  loop
    select contact.*
    into contact_record
    from public.contacts as contact
    where contact.id = target_contact_id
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

revoke all on function public.process_recovery(timestamptz)
from public, anon, authenticated;
grant execute on function public.process_recovery(timestamptz)
to service_role;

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

revoke all on function public.process_back_in_stock(uuid, uuid)
from public, anon, authenticated;
grant execute on function public.process_back_in_stock(uuid, uuid)
to service_role;

create or replace function public.cancel_lost_contact_follow_up_tasks()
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

  if old_stage_kind = 'lost'::public.stage_system_kind
    and new_stage_kind is distinct from 'lost'::public.stage_system_kind
  then
    -- Completion can hold a task lock while waiting for this contact's FK lock.
    update public.tasks as task
    set status = 'cancelled'::public.task_status
    where task.id in (
      select candidate.id
      from public.tasks as candidate
      where candidate.contact_id = new.id
        and candidate.status = 'open'::public.task_status
        and candidate.origin in (
          'recovery'::public.task_origin,
          'back_in_stock'::public.task_origin
        )
      for update skip locked
    );
  end if;

  return new;
end;
$$;

revoke all on function public.cancel_lost_contact_follow_up_tasks()
from public, anon, authenticated;

drop trigger if exists contacts_cancel_lost_follow_up_tasks
on public.contacts;
create trigger contacts_cancel_lost_follow_up_tasks
after update of stage_id on public.contacts
for each row
execute function public.cancel_lost_contact_follow_up_tasks();

create or replace function public.cancel_sold_out_back_in_stock_tasks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tasks
  set status = 'cancelled'::public.task_status
  where variant_id = new.id
    and origin = 'back_in_stock'::public.task_origin
    and status = 'open'::public.task_status;

  return new;
end;
$$;

revoke all on function public.cancel_sold_out_back_in_stock_tasks()
from public, anon, authenticated;

drop trigger if exists product_variants_cancel_sold_out_back_in_stock_tasks
on public.product_variants;
create trigger product_variants_cancel_sold_out_back_in_stock_tasks
after update of quantity on public.product_variants
for each row
when (old.quantity > 0 and new.quantity = 0)
execute function public.cancel_sold_out_back_in_stock_tasks();
