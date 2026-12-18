create type public.stock_movement_reason as enum (
  'initial',
  'manual',
  'sale',
  'sale_reverted'
);

create type public.media_kind as enum ('image', 'video');

create type public.job_status as enum ('pending', 'running', 'done', 'failed');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  brand text not null,
  model text not null,
  version text,
  year smallint constraint products_year_valid
    check (year is null or year between 2000 and 2100),
  power_w integer constraint products_power_w_positive
    check (power_w is null or power_w > 0),
  top_speed_kmh integer constraint products_top_speed_kmh_positive
    check (top_speed_kmh is null or top_speed_kmh > 0),
  range_km integer constraint products_range_km_positive
    check (range_km is null or range_km > 0),
  battery_voltage_v numeric(6, 1)
    constraint products_battery_voltage_v_positive
    check (battery_voltage_v is null or battery_voltage_v > 0),
  battery_capacity_ah numeric(6, 1)
    constraint products_battery_capacity_ah_positive
    check (battery_capacity_ah is null or battery_capacity_ah > 0),
  battery_type text,
  battery_removable boolean,
  wheel_size text,
  brakes text,
  dashboard text,
  included_items text[] not null default '{}',
  description text,
  video_url text constraint products_video_url_http
    check (video_url is null or video_url ~* '^https?://'),
  price numeric(12, 2) constraint products_price_nonnegative
    check (price is null or price >= 0),
  default_payment_condition text,
  active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint products_brand_model_version_unique
    unique nulls not distinct (brand, model, version)
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  color text not null constraint product_variants_color_nonempty
    check (pg_catalog.btrim(color) <> ''),
  color_hex text constraint product_variants_color_hex_valid
    check (color_hex is null or color_hex ~ '^#[0-9a-fA-F]{6}$'),
  quantity integer not null default 0
    constraint product_variants_quantity_nonnegative check (quantity >= 0),
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint product_variants_id_product_id_unique unique (id, product_id)
);

create unique index product_variants_product_color_lower_unique
on public.product_variants (product_id, pg_catalog.lower(color));

create table public.product_media (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  variant_id uuid,
  storage_path text not null unique,
  mime text not null,
  kind public.media_kind not null,
  position integer not null default 0,
  created_at timestamptz not null default pg_catalog.now(),
  constraint product_media_variant_product_fkey
    foreign key (variant_id, product_id)
    references public.product_variants (id, product_id)
    on delete cascade
);

create table public.stock_movements (
  id bigint generated always as identity primary key,
  variant_id uuid not null
    references public.product_variants (id) on delete cascade,
  "before" integer not null,
  "after" integer not null,
  delta integer generated always as ("after" - "before") stored,
  reason public.stock_movement_reason not null,
  actor_id uuid references public.profiles (id),
  note text,
  created_at timestamptz not null default pg_catalog.now()
);

create index stock_movements_variant_created_at_idx
on public.stock_movements (variant_id, created_at desc);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  run_at timestamptz not null default pg_catalog.now(),
  status public.job_status not null default 'pending',
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  last_error text,
  idempotency_key text unique,
  locked_at timestamptz,
  locked_by text,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create index jobs_pending_run_at_idx
on public.jobs (run_at)
where status = 'pending';

create or replace function public.log_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_quantity integer;
  movement_reason public.stock_movement_reason;
begin
  if tg_op = 'INSERT' then
    if new.quantity = 0 then
      return new;
    end if;

    previous_quantity := 0;
  else
    if new.quantity is not distinct from old.quantity then
      return new;
    end if;

    previous_quantity := old.quantity;
  end if;

  movement_reason := coalesce(
    nullif(pg_catalog.current_setting('app.stock_reason', true), '')
      ::public.stock_movement_reason,
    case
      when tg_op = 'INSERT' then 'initial'::public.stock_movement_reason
      else 'manual'::public.stock_movement_reason
    end
  );

  insert into public.stock_movements (
    variant_id,
    "before",
    "after",
    reason,
    actor_id
  )
  values (
    new.id,
    previous_quantity,
    new.quantity,
    movement_reason,
    auth.uid()
  );

  return new;
end;
$$;

revoke all on function public.log_stock_movement()
from public, anon, authenticated;

create or replace function public.enqueue_back_in_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.jobs (type, payload)
  values (
    'inventory.back_in_stock',
    pg_catalog.jsonb_build_object(
      'variant_id', new.id,
      'product_id', new.product_id
    )
  );

  return new;
end;
$$;

revoke all on function public.enqueue_back_in_stock()
from public, anon, authenticated;

create or replace function public.guard_product_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and not public.has_permission('prices.edit')
  then
    if tg_op = 'INSERT' and new.price is not null then
      raise exception using
        errcode = '42501',
        message = 'Changing product prices requires prices.edit';
    elsif tg_op = 'UPDATE'
      and new.price is distinct from old.price
    then
      raise exception using
        errcode = '42501',
        message = 'Changing product prices requires prices.edit';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_product_price()
from public, anon, authenticated;

create trigger products_set_updated_at
before update on public.products
for each row
execute function public.set_updated_at();

create trigger products_guard_price
before insert or update on public.products
for each row
execute function public.guard_product_price();

create trigger products_audit_row_change
after insert or update or delete on public.products
for each row
execute function public.audit_row_change();

create trigger product_variants_set_updated_at
before update on public.product_variants
for each row
execute function public.set_updated_at();

create trigger product_variants_audit_row_change
after insert or update or delete on public.product_variants
for each row
execute function public.audit_row_change();

create trigger product_variants_log_stock_movement
after insert or update of quantity on public.product_variants
for each row
execute function public.log_stock_movement();

create trigger product_variants_enqueue_back_in_stock
after update of quantity on public.product_variants
for each row
when (old.quantity = 0 and new.quantity > 0)
execute function public.enqueue_back_in_stock();

create trigger product_media_audit_row_change
after insert or update or delete on public.product_media
for each row
execute function public.audit_row_change();

create trigger jobs_set_updated_at
before update on public.jobs
for each row
execute function public.set_updated_at();

alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_media enable row level security;
alter table public.stock_movements enable row level security;
alter table public.jobs enable row level security;

revoke all on type
  public.stock_movement_reason,
  public.media_kind,
  public.job_status
from public, anon, authenticated;

grant usage on type
  public.stock_movement_reason,
  public.media_kind
to authenticated, service_role;

grant usage on type public.job_status to service_role;

revoke all on table
  public.products,
  public.product_variants,
  public.product_media,
  public.stock_movements,
  public.jobs
from public, anon, authenticated;

grant select on table
  public.products,
  public.product_variants,
  public.product_media
to authenticated;

grant insert, update, delete on table
  public.products,
  public.product_variants,
  public.product_media
to authenticated;

grant select on table public.stock_movements to authenticated;

grant all on table
  public.products,
  public.product_variants,
  public.product_media,
  public.stock_movements,
  public.jobs
to service_role;

create policy products_select_authenticated
on public.products
for select
to authenticated
using (public.current_role_key() is not null);

create policy products_insert_authorized
on public.products
for insert
to authenticated
with check (public.has_permission('inventory.edit'));

create policy products_update_authorized
on public.products
for update
to authenticated
using (public.has_permission('inventory.edit'))
with check (public.has_permission('inventory.edit'));

create policy products_delete_authorized
on public.products
for delete
to authenticated
using (public.has_permission('inventory.edit'));

create policy product_variants_select_authenticated
on public.product_variants
for select
to authenticated
using (public.current_role_key() is not null);

create policy product_variants_insert_authorized
on public.product_variants
for insert
to authenticated
with check (public.has_permission('inventory.edit'));

create policy product_variants_update_authorized
on public.product_variants
for update
to authenticated
using (public.has_permission('inventory.edit'))
with check (public.has_permission('inventory.edit'));

create policy product_variants_delete_authorized
on public.product_variants
for delete
to authenticated
using (public.has_permission('inventory.edit'));

create policy product_media_select_authenticated
on public.product_media
for select
to authenticated
using (public.current_role_key() is not null);

create policy product_media_insert_authorized
on public.product_media
for insert
to authenticated
with check (public.has_permission('inventory.edit'));

create policy product_media_update_authorized
on public.product_media
for update
to authenticated
using (public.has_permission('inventory.edit'))
with check (public.has_permission('inventory.edit'));

create policy product_media_delete_authorized
on public.product_media
for delete
to authenticated
using (public.has_permission('inventory.edit'));

create policy stock_movements_select_authorized
on public.stock_movements
for select
to authenticated
using (public.has_permission('inventory.edit'));
