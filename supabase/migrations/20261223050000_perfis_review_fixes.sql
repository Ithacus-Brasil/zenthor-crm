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
  if new.anonymized_at is distinct from old.anonymized_at
    and coalesce(
      pg_catalog.current_setting('app.anonymizing_contact', true),
      ''
    ) <> old.id::text
  then
    raise exception using
      errcode = '23514',
      message = 'Anonymized timestamp is managed by anonymize_contact';
  end if;

  if old.anonymized_at is not null
    and (
      new.name is distinct from old.name
      or new.phone_e164 is distinct from old.phone_e164
      or new.wa_jid is distinct from old.wa_jid
      or new.city is distinct from old.city
      or new.notes is distinct from old.notes
    )
  then
    raise exception using
      errcode = '23514',
      message = 'Anonymized contact identity cannot be changed';
  end if;

  if (
      new.assignee_user_id is distinct from old.assignee_user_id
      or new.assignee_kind is distinct from old.assignee_kind
    )
    and auth.uid() is not null
    and not public.has_permission('contacts.reassign')
    and not (
      old.assignee_kind = 'ai'::public.assignee_kind
      and old.assignee_user_id is null
      and new.assignee_kind = 'none'::public.assignee_kind
      and new.assignee_user_id is null
    )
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

  if (
      contact_record.assignee_user_id is distinct from seller_id
      or contact_record.assignee_kind is distinct from 'user'::public.assignee_kind
    )
    and not (
      contact_record.assignee_kind = 'none'::public.assignee_kind
      and contact_record.assignee_user_id is null
      and seller_id = auth.uid()
      and not public.has_permission('contacts.claim')
      and not public.has_permission('contacts.reassign')
    )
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

  visit_stage_id := public.automatic_stage_id('visit_scheduled');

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
      from (
        select contact_record.assignee_user_id as user_id
        where contact_record.assignee_user_id is not null
        union
        select profile.id
        from public.profiles as profile
        where profile.active
          and public.role_has_permission(
            profile.role_key,
            'contacts.reassign'
          )
      ) as recipient
      join public.profiles as profile
        on profile.id = recipient.user_id
        and profile.active;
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

create or replace function public.system_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
begin
  if not (
    public.has_permission('whatsapp.manage')
    or public.has_permission('system.manage')
  ) then
    raise exception using
      errcode = '42501',
      message = 'Permission denied';
  end if;

  return jsonb_build_object(
    'now', v_now,
    'workers', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'worker_id', worker.worker_id,
            'app_env', worker.app_env,
            'started_at', worker.started_at,
            'last_beat_at', worker.last_beat_at,
            'has_lock', worker.has_lock,
            'queue_depth', worker.queue_depth,
            'loop_lag_ms', worker.loop_lag_ms,
            'channel_status', worker.channel_status
          )
          order by worker.has_lock desc, worker.last_beat_at desc
        )
        from (
          select
            heartbeat.worker_id,
            heartbeat.app_env,
            heartbeat.started_at,
            heartbeat.last_beat_at,
            heartbeat.has_lock,
            heartbeat.queue_depth,
            heartbeat.loop_lag_ms,
            heartbeat.channel_status
          from public.worker_heartbeats as heartbeat
          where heartbeat.last_beat_at >= v_now - interval '24 hours'
          order by heartbeat.has_lock desc, heartbeat.last_beat_at desc
          limit 10
        ) as worker
      ),
      '[]'::jsonb
    ),
    'channel', coalesce(
      (
        select pg_catalog.jsonb_build_object(
          'label', channel.label,
          'phone_e164', channel.phone_e164,
          'status', channel.status,
          'last_connected_at', channel.last_connected_at,
          'disconnected_since', channel.disconnected_since,
          'last_error', channel.last_error
        )
        from public.channels as channel
        order by channel.created_at
        limit 1
      ),
      pg_catalog.jsonb_build_object(
        'label', null,
        'phone_e164', null,
        'status', null,
        'last_connected_at', null,
        'disconnected_since', null,
        'last_error', null
      )
    ),
    'jobs', jsonb_build_object(
      'pending', (
        select count(*)::integer
        from public.jobs as job
        where job.status = 'pending'::public.job_status
      ),
      'due', (
        select count(*)::integer
        from public.jobs as job
        where job.status = 'pending'::public.job_status
          and job.run_at <= v_now
      ),
      'running', (
        select count(*)::integer
        from public.jobs as job
        where job.status = 'running'::public.job_status
      ),
      'failed_24h', (
        select count(*)::integer
        from public.jobs as job
        where job.status = 'failed'::public.job_status
          and job.updated_at >= v_now - interval '24 hours'
      ),
      'recent_failures', coalesce(
        (
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'type', failure.type,
              'last_error', case
                when failure.last_error is null then null
                else pg_catalog.left(failure.last_error, 300)
              end,
              'attempts', failure.attempts,
              'updated_at', failure.updated_at
            )
            order by failure.updated_at desc
          )
          from (
            select
              job.type,
              job.last_error,
              job.attempts,
              job.updated_at
            from public.jobs as job
            where job.status = 'failed'::public.job_status
              and job.updated_at >= v_now - interval '24 hours'
            order by job.updated_at desc
            limit 10
          ) as failure
        ),
        '[]'::jsonb
      )
    ),
    'alerts', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'kind', alert.kind,
            'active_since', alert.active_since,
            'notified_at', alert.notified_at,
            'resolved_at', alert.resolved_at
          )
          order by alert.kind
        )
        from public.system_alerts as alert
      ),
      '[]'::jsonb
    )
  );
end;
$$;

comment on function public.system_status() is
  'Security-definer status RPC; whatsapp.manage or system.manage is checked before reading worker jobs.';

do $migration$
declare
  function_definition text;
  old_seller_check text := $old_seller$
      if v_seller_id is not null
        and v_seller_id is distinct from auth.uid()
        and not public.has_permission('contacts.reassign')
      then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'seller',
            'message', 'Sem permissão para atribuir vendedor.'
          )
        );
        v_errors := v_errors || v_row_errors;
        continue;
      end if;
$old_seller$;
  old_section text := $old$
      if v_match_count = 0 then
        v_field := 'phone';
$old$;
  new_section text := $new$
      if v_seller_id is not null
        and v_seller_id is distinct from auth.uid()
        and not public.has_permission('contacts.reassign')
        and (
          v_match_count = 0
          or exists (
            select 1
            from public.contacts as matched_contact
            where matched_contact.id = v_contact_id
              and matched_contact.assignee_kind = 'none'
          )
        )
      then
        v_row_errors := v_row_errors || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'row', v_row,
            'field', 'seller',
            'message', 'Sem permissão para atribuir vendedor.'
          )
        );
        v_errors := v_errors || v_row_errors;
        continue;
      end if;

      if v_match_count = 0 then
        v_field := 'phone';
$new$;
begin
  function_definition := pg_catalog.pg_get_functiondef(
    'public.import_contacts(jsonb)'::regprocedure
  );

  if pg_catalog.strpos(function_definition, old_seller_check) > 0 then
    function_definition := pg_catalog.replace(
      function_definition,
      old_seller_check,
      ''
    );
  end if;

  if pg_catalog.strpos(function_definition, new_section) = 0 then
    if pg_catalog.strpos(function_definition, old_section) = 0 then
      raise exception 'Could not patch the seller authorization section in import_contacts';
    end if;

    function_definition := pg_catalog.replace(
      function_definition,
      old_section,
      new_section
    );
  end if;

  execute function_definition;
end;
$migration$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_role text;
begin
  requested_role := coalesce(
    new.raw_user_meta_data ->> 'role_key',
    new.raw_app_meta_data ->> 'role',
    'seller'
  );

  if not exists (
    select 1
    from public.roles
    where key = requested_role
  ) then
    raise exception using
      errcode = '22023',
      message = 'Unknown role key';
  end if;

  insert into public.profiles (id, full_name, email, role_key)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.email,
    requested_role
  );

  return new;
end;
$$;
