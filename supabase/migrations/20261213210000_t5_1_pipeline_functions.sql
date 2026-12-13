create type public.sale_payment_method as enum (
  'credit_card',
  'pix',
  'cash',
  'down_payment_card'
);

create type public.sale_delivery_type as enum (
  'store_pickup',
  'home_delivery'
);

alter table public.sales
  add column payment_method public.sale_payment_method;

update public.sales
set payment_method = 'pix'
where payment_method is null;

alter table public.sales
  alter column payment_method set not null,
  add column down_payment numeric(12, 2),
  add column installments smallint,
  add column delivery_type public.sale_delivery_type,
  add column delivery_date date,
  add column note text,
  add constraint sales_down_payment_valid
    check (down_payment is null or (down_payment >= 0 and down_payment <= value)),
  add constraint sales_installments_valid
    check (installments is null or installments between 1 and 24),
  add constraint sales_note_length
    check (note is null or pg_catalog.char_length(note) <= 1000);

alter table public.contacts
  add column lost_expected_price numeric(12, 2),
  add column lost_where text,
  add column lost_back_in_stock_alert boolean not null default false,
  add column recovery_date date,
  add constraint contacts_lost_expected_price_nonnegative
    check (lost_expected_price is null or lost_expected_price >= 0),
  add constraint contacts_lost_where_length
    check (lost_where is null or pg_catalog.char_length(lost_where) <= 200);

create or replace function public.prepare_contact_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_stage_kind public.stage_system_kind;
begin
  if auth.uid() is not null
    and coalesce(pg_catalog.current_setting('app.pipeline_rpc', true), '') <> 'on'
  then
    if new.stage_id is not null then
      select stage.system_kind
      into new_stage_kind
      from public.pipeline_stages as stage
      where stage.id = new.stage_id;

      if new_stage_kind in ('won', 'lost') then
        raise exception using
          errcode = '42501',
          message = 'Terminal stages must be changed through pipeline RPCs';
      end if;
    end if;

    if new.lost_reason_id is not null
      or new.lost_comment is not null
      or new.lost_at is not null
      or new.lost_variant_id is not null
      or new.lost_expected_price is not null
      or new.lost_where is not null
      or new.lost_back_in_stock_alert
      or new.recovery_date is not null
    then
      raise exception using
        errcode = '42501',
        message = 'Lost fields must be changed through pipeline RPCs';
    end if;
  end if;

  if auth.uid() is not null
    and not public.has_permission('contacts.reassign')
  then
    if new.assignee_user_id is not null
      and new.assignee_user_id is distinct from auth.uid()
    then
      raise exception using
        errcode = '42501',
        message = 'Reassigning contacts requires contacts.reassign';
    end if;

    if new.assignee_kind = 'none' then
      new.assignee_kind := 'user';
      new.assignee_user_id := auth.uid();
    end if;
  end if;

  if new.stage_id is not null then
    new.stage_entered_at := pg_catalog.now();
  end if;

  if new.opt_out then
    new.opt_out_at := pg_catalog.now();
  end if;

  return new;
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
    and not (
      old.assignee_user_id is null
      and new.assignee_kind = 'user'
      and new.assignee_user_id = auth.uid()
    )
  then
    raise exception using
      errcode = '42501',
      message = 'Reassigning contacts requires contacts.reassign';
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

create or replace function public.guard_sale_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.id is distinct from old.id
    or new.contact_id is distinct from old.contact_id
    or new.product_id is distinct from old.product_id
    or new.variant_id is distinct from old.variant_id
    or new.value is distinct from old.value
    or new.seller_id is distinct from old.seller_id
    or new.sold_at is distinct from old.sold_at
    or new.payment_method is distinct from old.payment_method
    or new.down_payment is distinct from old.down_payment
    or new.installments is distinct from old.installments
    or new.delivery_type is distinct from old.delivery_type
    or new.delivery_date is distinct from old.delivery_date
    or new.note is distinct from old.note
    or new.created_at is distinct from old.created_at
    or (
      old.reverted_at is not null
      and new.reverted_at is distinct from old.reverted_at
    )
  then
    raise exception using
      errcode = '23514',
      message = 'Sales are immutable except for reverting';
  end if;

  return new;
end;
$$;

revoke insert on public.sales from authenticated;

create or replace function public.move_contact_stage(
  p_contact_id uuid,
  p_stage_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  old_stage_kind public.stage_system_kind;
  target_stage_kind public.stage_system_kind;
begin
  if not coalesce(public.can_see_contact(p_contact_id), false) then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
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

    if not coalesce(public.can_see_contact(p_contact_id), false) then
      raise exception using
        errcode = '42501',
        message = 'Contact is not visible';
    end if;

    if p_stage_id is not null then
      select stage.system_kind
      into target_stage_kind
      from public.pipeline_stages as stage
      where stage.id = p_stage_id
        and stage.active;

      if not found then
        raise exception using
          errcode = '22023',
          message = 'Target stage must be active';
      end if;
    end if;

    if contact_record.stage_id is not distinct from p_stage_id then
      perform pg_catalog.set_config('app.pipeline_rpc', '', true);
      return;
    end if;

    if target_stage_kind in ('won', 'lost') then
      raise exception using
        errcode = '22023',
        message = 'Use mark_won or mark_lost for terminal stages';
    end if;

    select stage.system_kind
    into old_stage_kind
    from public.pipeline_stages as stage
    where stage.id = contact_record.stage_id;

    if old_stage_kind = 'won' then
      raise exception using
        errcode = '42501',
        message = 'Sale must be reverted first';
    end if;

    if old_stage_kind = 'lost' then
      update public.contacts
      set stage_id = p_stage_id,
          lost_reason_id = null,
          lost_comment = null,
          lost_at = null,
          lost_variant_id = null,
          lost_expected_price = null,
          lost_where = null,
          lost_back_in_stock_alert = false,
          recovery_date = null
      where id = p_contact_id;
    else
      update public.contacts
      set stage_id = p_stage_id
      where id = p_contact_id;
    end if;
  exception
    when others then
      perform pg_catalog.set_config('app.pipeline_rpc', '', true);
      raise;
  end;

  perform pg_catalog.set_config('app.pipeline_rpc', '', true);
end;
$$;

revoke all on function public.move_contact_stage(uuid, uuid)
from public, anon, authenticated;
grant execute on function public.move_contact_stage(uuid, uuid)
to authenticated;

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
  event_actor_kind public.actor_kind;
  event_actor_id uuid;
  event_payload jsonb;
begin
  if not coalesce(public.can_see_contact(p_contact_id), false) then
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

    if not coalesce(public.can_see_contact(p_contact_id), false) then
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

    select actor.actor_kind, actor.actor_id
    into event_actor_kind, event_actor_id
    from public.activity_actor() as actor;

    event_payload := pg_catalog.jsonb_build_object(
      'reason_id', reason_record.id,
      'reason_kind', reason_record.system_kind,
      'recovery_date', final_recovery_date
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
      event_payload := event_payload
        || pg_catalog.jsonb_build_object('variant_id', final_variant_id);
    end if;

    -- T6/T7 hook: cancel open visits/tasks and support recovery lists/tasks.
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
      event_actor_kind,
      event_actor_id
    );
  exception
    when others then
      perform pg_catalog.set_config('app.pipeline_rpc', '', true);
      raise;
  end;

  perform pg_catalog.set_config('app.pipeline_rpc', '', true);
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

create or replace function public.mark_won(
  p_contact_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_value numeric,
  p_payment_method public.sale_payment_method,
  p_sale_date date,
  p_down_payment numeric default null,
  p_installments smallint default null,
  p_delivery_type public.sale_delivery_type default null,
  p_delivery_date date default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  won_stage_id uuid;
  today_sp date;
  sale_id uuid;
  final_note text;
begin
  if not coalesce(public.can_see_contact(p_contact_id), false) then
    raise exception using
      errcode = '42501',
      message = 'Contact is not visible';
  end if;

  today_sp := (pg_catalog.now() at time zone 'America/Sao_Paulo')::date;
  final_note := nullif(pg_catalog.btrim(p_note), '');

  if p_value is null or p_value <= 0 then
    raise exception using
      errcode = '22023',
      message = 'Sale value must be greater than zero';
  end if;

  if p_sale_date is null or p_sale_date > today_sp then
    raise exception using
      errcode = '22023',
      message = 'Sale date must be today or earlier';
  end if;

  if p_payment_method is null then
    raise exception using
      errcode = '22023',
      message = 'Payment method is required';
  end if;

  if p_down_payment is not null
    and (p_down_payment < 0 or p_down_payment > p_value)
  then
    raise exception using
      errcode = '22023',
      message = 'Down payment must be between zero and sale value';
  end if;

  if p_payment_method = 'down_payment_card'
    and coalesce(p_down_payment, 0) <= 0
  then
    raise exception using
      errcode = '22023',
      message = 'Down payment card requires a positive down payment';
  end if;

  if p_installments is not null
    and p_payment_method not in ('credit_card', 'down_payment_card')
  then
    raise exception using
      errcode = '22023',
      message = 'Installments require card payment';
  end if;

  if p_installments is not null
    and p_installments not between 1 and 24
  then
    raise exception using
      errcode = '22023',
      message = 'Installments must be between 1 and 24';
  end if;

  if p_delivery_date is not null and p_delivery_date < p_sale_date then
    raise exception using
      errcode = '22023',
      message = 'Delivery date cannot be before sale date';
  end if;

  if final_note is not null and pg_catalog.char_length(final_note) > 1000 then
    raise exception using
      errcode = '22023',
      message = 'Sale note cannot exceed 1000 characters';
  end if;

  if not exists (
    select 1
    from public.product_variants as variant
    where variant.id = p_variant_id
      and variant.product_id = p_product_id
  ) then
    raise exception using
      errcode = '22023',
      message = 'Variant does not belong to product';
  end if;

  select stage.id
  into won_stage_id
  from public.pipeline_stages as stage
  where stage.system_kind = 'won'
    and stage.active;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'Won stage must be active';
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

    if not coalesce(public.can_see_contact(p_contact_id), false) then
      raise exception using
        errcode = '42501',
        message = 'Contact is not visible';
    end if;

    if exists (
      select 1
      from public.sales as sale
      where sale.contact_id = p_contact_id
        and sale.reverted_at is null
    ) then
      raise exception using
        errcode = '22023',
        message = 'Contact already has an unreverted sale';
    end if;

    insert into public.sales (
      contact_id,
      product_id,
      variant_id,
      value,
      seller_id,
      sold_at,
      payment_method,
      down_payment,
      installments,
      delivery_type,
      delivery_date,
      note
    )
    values (
      p_contact_id,
      p_product_id,
      p_variant_id,
      p_value,
      case
        when contact_record.assignee_kind = 'user'
          then contact_record.assignee_user_id
        else auth.uid()
      end,
      (p_sale_date + time '12:00') at time zone 'America/Sao_Paulo',
      p_payment_method,
      p_down_payment,
      p_installments,
      p_delivery_type,
      p_delivery_date,
      final_note
    )
    returning id into sale_id;

    -- T6/T7 hook: cancel pending reminders and follow-ups.
    update public.contacts
    set stage_id = won_stage_id,
        lost_reason_id = null,
        lost_comment = null,
        lost_at = null,
        lost_variant_id = null,
        lost_expected_price = null,
        lost_where = null,
        lost_back_in_stock_alert = false,
        recovery_date = null
    where id = p_contact_id;
  exception
    when others then
      perform pg_catalog.set_config('app.pipeline_rpc', '', true);
      raise;
  end;

  perform pg_catalog.set_config('app.pipeline_rpc', '', true);
  return sale_id;
end;
$$;

revoke all on function public.mark_won(
  uuid,
  uuid,
  uuid,
  numeric,
  public.sale_payment_method,
  date,
  numeric,
  smallint,
  public.sale_delivery_type,
  date,
  text
)
from public, anon, authenticated;
grant execute on function public.mark_won(
  uuid,
  uuid,
  uuid,
  numeric,
  public.sale_payment_method,
  date,
  numeric,
  smallint,
  public.sale_delivery_type,
  date,
  text
)
to authenticated;
