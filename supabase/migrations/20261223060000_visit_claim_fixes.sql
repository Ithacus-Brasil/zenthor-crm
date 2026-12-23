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

  if contact_record.assignee_user_id is null
    and contact_record.assignee_kind in (
      'none'::public.assignee_kind,
      'ai'::public.assignee_kind
    )
    and seller_id = auth.uid()
    and not public.has_permission('contacts.claim')
    and not public.has_permission('contacts.reassign')
  then
    raise exception using
      errcode = '42501',
      message = 'Scheduling a visit for an unassigned contact requires contacts.claim';
  end if;

  if (
      contact_record.assignee_user_id is distinct from seller_id
      or contact_record.assignee_kind is distinct from 'user'::public.assignee_kind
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
      and new.stage_id is distinct from old.stage_id
      and exists (
        select 1
        from public.pipeline_stages as stage
        where stage.id = new.stage_id
          and stage.system_kind = 'disqualified'::public.stage_system_kind
      )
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
