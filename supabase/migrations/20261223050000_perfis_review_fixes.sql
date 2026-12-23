alter table public.permissions
  add column requires text[] not null default '{}'::text[];

update public.permissions
set requires = array['inventory.edit']::text[]
where key = 'prices.edit';

update public.permissions
set requires = array['contacts.view_all']::text[]
where key in ('contacts.reassign', 'dashboard.view_all');

insert into public.role_permissions (role_key, permission_key)
select distinct grant_row.role_key, dependency.permission_key
from public.role_permissions as grant_row
join public.permissions as permission
  on permission.key = grant_row.permission_key
cross join lateral pg_catalog.unnest(permission.requires)
  as dependency(permission_key)
on conflict (role_key, permission_key) do nothing;

create or replace function public.set_role_permission(
  p_role text,
  p_permission text,
  p_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('users.manage') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to manage roles';
  end if;

  if p_role = 'admin' then
    raise exception using
      errcode = '42501',
      message = 'Admin permissions cannot be changed';
  end if;

  if p_enabled is null then
    raise exception using
      errcode = '22023',
      message = 'Permission state is required';
  end if;

  if p_enabled then
    insert into public.role_permissions (role_key, permission_key)
    values (p_role, p_permission)
    on conflict (role_key, permission_key) do nothing;

    insert into public.role_permissions (role_key, permission_key)
    select p_role, dependency.permission_key
    from public.permissions as permission
    cross join lateral pg_catalog.unnest(permission.requires)
      as dependency(permission_key)
    where permission.key = p_permission
    on conflict (role_key, permission_key) do nothing;
  else
    delete from public.role_permissions as grant_row
    where grant_row.role_key = p_role
      and (
        grant_row.permission_key = p_permission
        or exists (
          select 1
          from public.permissions as dependent
          where dependent.key = grant_row.permission_key
            and p_permission = any(dependent.requires)
        )
      );
  end if;
end;
$$;

create or replace function public.guard_contact_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_stage_kind public.stage_system_kind;
  new_stage_kind public.stage_system_kind;
begin
  if (
      new.assignee_user_id is distinct from old.assignee_user_id
      or new.assignee_kind is distinct from old.assignee_kind
    )
    and auth.uid() is not null
    and not public.has_permission('contacts.reassign')
  then
    if old.assignee_user_id is null
      and new.assignee_kind = 'user'
      and new.assignee_user_id = auth.uid()
    then
      if not public.has_permission('contacts.claim') then
        raise exception using
          errcode = '42501',
          message = 'Claiming unassigned contacts requires contacts.claim';
      end if;
    else
      raise exception using
        errcode = '42501',
        message = 'Reassigning contacts requires contacts.reassign';
    end if;
  end if;

  if auth.uid() is not null
    and coalesce(pg_catalog.current_setting('app.pipeline_rpc', true), '') <> 'on'
  then
    if new.stage_id is distinct from old.stage_id then
      select stage.system_kind
      into old_stage_kind
      from public.pipeline_stages as stage
      where stage.id = old.stage_id;

      select stage.system_kind
      into new_stage_kind
      from public.pipeline_stages as stage
      where stage.id = new.stage_id;

      if new_stage_kind in ('won', 'lost')
        or old_stage_kind in ('won', 'lost')
      then
        raise exception using
          errcode = '42501',
          message = 'Terminal stages must be changed through pipeline RPCs';
      end if;
    end if;

    if new.lost_reason_id is distinct from old.lost_reason_id
      or new.lost_comment is distinct from old.lost_comment
      or new.lost_at is distinct from old.lost_at
      or new.lost_expected_price is distinct from old.lost_expected_price
      or new.lost_where is distinct from old.lost_where
      or new.lost_back_in_stock_alert is distinct from old.lost_back_in_stock_alert
      or new.recovery_date is distinct from old.recovery_date
      or (
        new.lost_variant_id is distinct from old.lost_variant_id
        and not (
          new.lost_variant_id is null
          and not exists (
            select 1
            from public.product_variants as variant
            where variant.id = old.lost_variant_id
          )
          and new.lost_reason_id is not distinct from old.lost_reason_id
          and new.lost_comment is not distinct from old.lost_comment
          and new.lost_at is not distinct from old.lost_at
          and new.lost_expected_price is not distinct from old.lost_expected_price
          and new.lost_where is not distinct from old.lost_where
          and new.lost_back_in_stock_alert is not distinct from old.lost_back_in_stock_alert
          and new.recovery_date is not distinct from old.recovery_date
        )
      )
    then
      raise exception using
        errcode = '42501',
        message = 'Lost fields must be changed through pipeline RPCs';
    end if;
  end if;

  if new.stage_id is distinct from old.stage_id then
    new.stage_entered_at := pg_catalog.now();
  end if;

  if not old.opt_out and new.opt_out then
    new.opt_out_at := pg_catalog.now();
  end if;

  return new;
end;
$$;

create or replace function public.process_handoff_alerts(p_now timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  conversation_id uuid;
  alert_minutes integer;
  processed_count integer := 0;
  notification_title text;
begin
  select settings.handoff_alert_minutes
  into alert_minutes
  from public.ai_settings as settings
  where settings.id = 1;

  for contact_record in
    select contact.*
    from public.contacts as contact
    where contact.handoff_alert_at <= p_now
    order by contact.handoff_alert_at, contact.id
    for update skip locked
  loop
    update public.contacts
    set handoff_alert_at = null
    where id = contact_record.id;

    processed_count := processed_count + 1;

    if contact_record.handoff_at is not null
      and not exists (
        select 1
        from public.pipeline_stages as stage
        where stage.id = contact_record.stage_id
          and stage.system_kind = 'disqualified'::public.stage_system_kind
      )
      and not exists (
        select 1
        from public.conversations as conversation
        join public.messages as message
          on message.conversation_id = conversation.id
        where conversation.contact_id = contact_record.id
          and message.sender_kind = 'user'::public.sender_kind
          and message.created_at > contact_record.handoff_at
      )
    then
      select conversation.id
      into conversation_id
      from public.conversations as conversation
      where conversation.contact_id = contact_record.id
      order by conversation.last_message_at desc nulls last, conversation.id
      limit 1;

      notification_title := 'Sem resposta: ' || coalesce(
        nullif(pg_catalog.btrim(contact_record.name), ''),
        contact_record.phone_e164,
        'contato'
      );

      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link,
        contact_id,
        available_at
      )
      select
        profile.id,
        'handoff_no_reply'::public.notification_type,
        notification_title,
        'Lead da IA sem resposta há ' || alert_minutes::text || ' min',
        case
          when conversation_id is null then null
          else '/conversas?c=' || conversation_id::text
        end,
        contact_record.id,
        p_now
      from public.profiles as profile
      where profile.active
        and public.role_has_permission(
          profile.role_key,
          'contacts.reassign'
        );
    end if;
  end loop;

  return processed_count;
end;
$$;

create or replace function private.require_demo_admin()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('system.manage') then
    raise exception using
      errcode = '42501',
      message = 'demo_admin_only';
  end if;
end;
$$;
