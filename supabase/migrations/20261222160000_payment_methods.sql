create table public.payment_methods (
  key text primary key
    constraint payment_methods_key_format
    check (key ~ '^[a-z0-9_]{1,40}$'),
  label text not null
    constraint payment_methods_label_length
    check (pg_catalog.char_length(pg_catalog.btrim(label)) between 1 and 60),
  enabled boolean not null default true,
  requires_down_payment boolean not null default false,
  allows_installments boolean not null default false,
  position integer not null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create unique index payment_methods_label_unique
on public.payment_methods (
  pg_catalog.lower(pg_catalog.btrim(label))
);

create trigger payment_methods_set_updated_at
before update on public.payment_methods
for each row
execute function public.set_updated_at();

create trigger payment_methods_audit
after insert or update or delete on public.payment_methods
for each row
execute function public.audit_row_change();

create function public.guard_payment_method_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key is distinct from old.key then
    raise exception using
      errcode = '22023',
      message = 'Payment method key is immutable';
  end if;

  return new;
end;
$$;

create trigger payment_methods_guard_key
before update of key on public.payment_methods
for each row
execute function public.guard_payment_method_key();

revoke all on function public.guard_payment_method_key()
from public, anon, authenticated;

alter table public.payment_methods enable row level security;

revoke all on public.payment_methods from public, anon, authenticated;
grant select on public.payment_methods to authenticated, service_role;
grant insert on public.payment_methods to authenticated;
grant update (label, enabled, requires_down_payment, allows_installments, position)
on public.payment_methods
to authenticated;

create policy payment_methods_select_active_staff
on public.payment_methods
for select
to authenticated
using (public.current_role_key() is not null);

create policy payment_methods_insert_ai_configurers
on public.payment_methods
for insert
to authenticated
with check (public.has_permission('ai.configure'));

create policy payment_methods_update_ai_configurers
on public.payment_methods
for update
to authenticated
using (public.has_permission('ai.configure'))
with check (public.has_permission('ai.configure'));

insert into public.payment_methods (
  key,
  label,
  enabled,
  requires_down_payment,
  allows_installments,
  position
)
select
  seed.key,
  seed.label,
  coalesce(
    seed.key = any(settings.payment_methods::text[]),
    true
  ),
  seed.requires_down_payment,
  seed.allows_installments,
  seed.position
from (
  values
    ('credit_card', 'Cartão de crédito', false, true, 1),
    ('pix', 'Pix', false, false, 2),
    ('cash', 'Dinheiro', false, false, 3),
    ('down_payment_card', 'Entrada + cartão', true, true, 4)
) as seed(key, label, requires_down_payment, allows_installments, position)
left join public.ai_settings as settings
  on settings.id = 1;

revoke update (payment_methods)
on public.ai_settings
from authenticated;

drop function public.mark_won(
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
);

alter table public.sales
  alter column payment_method type text
  using payment_method::text,
  add constraint sales_payment_method_fkey
  foreign key (payment_method)
  references public.payment_methods (key)
  on update restrict
  on delete restrict;

create function public.mark_won(
  p_contact_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_value numeric,
  p_payment_method text,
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
  method_requires_down_payment boolean;
  method_allows_installments boolean;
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

  select method.requires_down_payment, method.allows_installments
  into method_requires_down_payment, method_allows_installments
  from public.payment_methods as method
  where method.key = p_payment_method
    and method.enabled;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'Payment method is not available';
  end if;

  if p_down_payment is not null
    and (p_down_payment < 0 or p_down_payment > p_value)
  then
    raise exception using
      errcode = '22023',
      message = 'Down payment must be between zero and sale value';
  end if;

  if method_requires_down_payment
    and coalesce(p_down_payment, 0) <= 0
  then
    raise exception using
      errcode = '22023',
      message = 'Down payment card requires a positive down payment';
  end if;

  if p_installments is not null
    and not method_allows_installments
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
  text,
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
  text,
  date,
  numeric,
  smallint,
  public.sale_delivery_type,
  date,
  text
)
to authenticated;
