update public.automation_messages as message
set template =
  'Bom dia, {name}! Passando para confirmar sua visita hoje às {time} na {store_name}. Qualquer coisa é só chamar por aqui.'
where message.code = 'M5'::public.automation_code
  and message.template =
    'Bom dia, {nome}! Passando para confirmar sua visita hoje às {hora} na {loja}. Qualquer coisa é só chamar por aqui.';

update public.automation_messages as message
set template =
  'Oi, {name}! Falta pouco para a sua visita às {time} na {store_name}. Estamos te esperando!'
where message.code = 'M6'::public.automation_code
  and message.template =
    'Oi, {nome}! Falta pouco para a sua visita às {hora} na {loja}. Estamos te esperando!';

create or replace function public.set_task_completed_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'done'::public.task_status then
      new.completed_at := coalesce(new.completed_at, pg_catalog.now());
    elsif new.status = 'open'::public.task_status then
      new.completed_at := null;
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.set_task_completed_at()
from public, anon, authenticated;

create trigger tasks_set_completed_at
before update of status on public.tasks
for each row
execute function public.set_task_completed_at();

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
      actor_id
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
      event_actor_id
    );
  elsif old.status is distinct from new.status
    and new.status = 'done'::public.task_status
  then
    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id
    )
    values (
      new.contact_id,
      'task_done'::public.activity_type,
      pg_catalog.jsonb_build_object(
        'task_id', new.id,
        'title', new.title
      ),
      event_actor_kind,
      event_actor_id
    );
  end if;

  return new;
end;
$$;

revoke all on function public.record_task_activity()
from public, anon, authenticated;

create trigger tasks_record_created_activity
after insert on public.tasks
for each row
execute function public.record_task_activity();

create trigger tasks_record_done_activity
after update of status on public.tasks
for each row
when (
  old.status is distinct from new.status
  and new.status = 'done'::public.task_status
)
execute function public.record_task_activity();

create or replace function public.guard_task_contact_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and new.contact_id is distinct from old.contact_id
    and new.contact_id is not null
    and not public.can_see_contact(new.contact_id)
  then
    raise exception using
      errcode = '42501',
      message = 'Task contact is not visible to current user';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_task_contact_visibility()
from public, anon, authenticated;

create trigger tasks_guard_contact_visibility
before update of contact_id on public.tasks
for each row
execute function public.guard_task_contact_visibility();

drop policy tasks_update_assigned_or_manager on public.tasks;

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
);
