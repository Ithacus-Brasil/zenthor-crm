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
  final_product_id uuid;
  final_product_label text;
  final_variant_color text;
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

create or replace function public.record_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_actor_kind public.actor_kind;
  event_actor_id uuid;
  product_label text;
  variant_color text;
begin
  perform pg_catalog.set_config('app.stock_reason', 'sale', true);
  perform pg_catalog.set_config('app.stock_sale_id', new.id::text, true);

  begin
    update public.product_variants
    set quantity = quantity - 1
    where id = new.variant_id;
  exception
    when check_violation then
      perform pg_catalog.set_config('app.stock_reason', '', true);
      perform pg_catalog.set_config('app.stock_sale_id', '', true);
      raise exception using
        errcode = 'P0001',
        message = 'Variant out of stock';
  end;

  perform pg_catalog.set_config('app.stock_reason', '', true);
  perform pg_catalog.set_config('app.stock_sale_id', '', true);

  update public.contacts
  set status = 'customer'
  where id = new.contact_id;

  select pg_catalog.concat_ws(
      ' ',
      product.brand,
      product.model,
      product.version
    ),
    variant.color
  into product_label, variant_color
  from public.products as product
  join public.product_variants as variant
    on variant.product_id = product.id
  where product.id = new.product_id
    and variant.id = new.variant_id;

  select actor.actor_kind, actor.actor_id
  into event_actor_kind, event_actor_id
  from public.activity_actor() as actor;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    new.contact_id,
    'won',
    pg_catalog.jsonb_build_object(
      'sale_id', new.id,
      'product_id', new.product_id,
      'product_label', product_label,
      'variant_id', new.variant_id,
      'variant_color', variant_color,
      'value', new.value,
      'payment_method', new.payment_method,
      'installments', new.installments,
      'delivery_date', new.delivery_date
    ),
    event_actor_kind,
    event_actor_id
  );

  return new;
end;
$$;
