create extension if not exists pg_trgm with schema extensions;

alter table public.source_details
  add constraint source_details_id_source_type_unique unique (id, source_type);

create type public.contact_status as enum ('lead', 'customer');

create type public.assignee_kind as enum ('none', 'ai', 'user');

create type public.actor_kind as enum ('user', 'ai', 'system');

create type public.activity_type as enum (
  'created',
  'stage_changed',
  'assigned',
  'visit_scheduled',
  'visit_attended',
  'visit_no_show',
  'visit_cancelled',
  'task_created',
  'task_done',
  'won',
  'lost',
  'note',
  'opt_out',
  'ai_handoff',
  'field_changed'
);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  name text,
  phone_e164 text unique constraint contacts_phone_e164_valid
    check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  wa_jid text unique,
  city text,
  status public.contact_status not null default 'lead',
  stage_id uuid references public.pipeline_stages (id) on delete restrict,
  stage_entered_at timestamptz,
  assignee_kind public.assignee_kind not null default 'none',
  assignee_user_id uuid references public.profiles (id) on delete set null,
  source_type public.source_type,
  source_detail_id uuid,
  model_interest_id uuid references public.products (id) on delete set null,
  lost_reason_id uuid references public.lost_reasons (id) on delete restrict,
  lost_comment text,
  lost_at timestamptz,
  lost_variant_id uuid references public.product_variants (id) on delete set null,
  opt_out boolean not null default false,
  opt_out_at timestamptz,
  automations_paused boolean not null default false,
  qualification_incomplete boolean not null default false,
  ad_referral jsonb,
  notes text,
  first_inbound_at timestamptz,
  first_response_at timestamptz,
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  handoff_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint contacts_assignee_user_valid
    check ((assignee_kind = 'user') = (assignee_user_id is not null)),
  constraint contacts_source_detail_requires_type
    check (source_detail_id is null or source_type is not null),
  constraint contacts_source_detail_type_fkey
    foreign key (source_detail_id, source_type)
    references public.source_details (id, source_type)
);

create index contacts_stage_id_idx on public.contacts (stage_id);
create index contacts_assignee_user_id_idx on public.contacts (assignee_user_id);
create index contacts_lost_reason_id_idx on public.contacts (lost_reason_id);
create index contacts_city_idx on public.contacts (city);
create index contacts_name_trgm_idx
on public.contacts using gin (name extensions.gin_trgm_ops);

create table public.contact_tags (
  contact_id uuid not null
    references public.contacts (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (contact_id, tag_id)
);

create table public.activities (
  id bigint generated always as identity primary key,
  contact_id uuid not null
    references public.contacts (id) on delete cascade,
  type public.activity_type not null,
  payload jsonb not null default '{}'::jsonb,
  actor_kind public.actor_kind not null,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now()
);

create index activities_contact_created_at_idx
on public.activities (contact_id, created_at desc);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null
    references public.contacts (id) on delete restrict,
  product_id uuid not null
    references public.products (id) on delete restrict,
  variant_id uuid not null,
  value numeric(12, 2) not null constraint sales_value_nonnegative
    check (value >= 0),
  seller_id uuid references public.profiles (id) on delete set null,
  sold_at timestamptz not null default pg_catalog.now(),
  reverted_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint sales_variant_product_fkey
    foreign key (variant_id, product_id)
    references public.product_variants (id, product_id) on delete restrict
);

create or replace function public.prepare_sale_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reverted_at is not null then
    raise exception using
      errcode = '23514',
      message = 'Sales must be inserted unreverted';
  end if;

  if auth.uid() is not null
    and not public.has_permission('contacts.reassign')
  then
    if new.seller_id is null then
      new.seller_id := auth.uid();
    elsif new.seller_id is distinct from auth.uid() then
      raise exception using
        errcode = '42501',
        message = 'Sellers can only attribute sales to themselves';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.prepare_sale_insert()
from public, anon, authenticated;

alter table public.stock_movements
  add column sale_id uuid references public.sales (id) on delete set null;

create or replace function public.activity_actor()
returns table (actor_kind public.actor_kind, actor_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case
      when auth.uid() is not null then 'user'::public.actor_kind
      else coalesce(
        nullif(pg_catalog.current_setting('app.actor_kind', true), '')::public.actor_kind,
        'system'::public.actor_kind
      )
    end,
    auth.uid()
$$;

revoke all on function public.activity_actor()
from public, anon, authenticated;

create or replace function public.can_see_contact(p_contact_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.current_role_key() is not null
    and exists (
      select 1
      from public.contacts as contact
      where contact.id = p_contact_id
        and (
          public.has_permission('contacts.view_all')
          or contact.assignee_user_id = auth.uid()
          or contact.assignee_user_id is null
        )
    )
$$;

revoke all on function public.can_see_contact(uuid)
from public, anon, authenticated;
grant execute on function public.can_see_contact(uuid) to authenticated;

create or replace function public.prepare_contact_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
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

revoke all on function public.prepare_contact_insert()
from public, anon, authenticated;

create or replace function public.guard_contact_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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

  if new.stage_id is distinct from old.stage_id then
    new.stage_entered_at := pg_catalog.now();
  end if;

  if not old.opt_out and new.opt_out then
    new.opt_out_at := pg_catalog.now();
  end if;

  return new;
end;
$$;

revoke all on function public.guard_contact_update()
from public, anon, authenticated;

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
    actor_id
  )
  values (
    new.id,
    'created',
    pg_catalog.jsonb_build_object(
      'source_type', new.source_type,
      'source_detail_id', new.source_detail_id
    ),
    event_actor_kind,
    event_actor_id
  );

  return new;
end;
$$;

revoke all on function public.record_contact_created()
from public, anon, authenticated;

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
      actor_id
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
      event_actor_id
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
      actor_id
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
      event_actor_id
    );
  end if;

  if not old.opt_out and new.opt_out then
    insert into public.activities (
      contact_id,
      type,
      payload,
      actor_kind,
      actor_id
    )
    values (
      new.id,
      'opt_out',
      pg_catalog.jsonb_build_object('opt_out', true),
      event_actor_kind,
      event_actor_id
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
      actor_id
    )
    values (
      new.id,
      'field_changed',
      pg_catalog.jsonb_build_object('fields', changed_fields),
      event_actor_kind,
      event_actor_id
    );
  end if;

  return new;
end;
$$;

revoke all on function public.record_contact_changes()
from public, anon, authenticated;

create or replace function public.log_stock_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous_quantity integer;
  movement_reason public.stock_movement_reason;
  movement_sale_id uuid;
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
  movement_sale_id := nullif(
    pg_catalog.current_setting('app.stock_sale_id', true),
    ''
  )::uuid;

  insert into public.stock_movements (
    variant_id,
    "before",
    "after",
    reason,
    actor_id,
    sale_id
  )
  values (
    new.id,
    previous_quantity,
    new.quantity,
    movement_reason,
    auth.uid(),
    movement_sale_id
  );

  return new;
end;
$$;

revoke all on function public.log_stock_movement()
from public, anon, authenticated;

create or replace function public.record_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_actor_kind public.actor_kind;
  event_actor_id uuid;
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
      'variant_id', new.variant_id,
      'value', new.value
    ),
    event_actor_kind,
    event_actor_id
  );

  return new;
end;
$$;

revoke all on function public.record_sale()
from public, anon, authenticated;

create or replace function public.restore_sale_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.set_config('app.stock_reason', 'sale_reverted', true);
  perform pg_catalog.set_config('app.stock_sale_id', new.id::text, true);

  update public.product_variants
  set quantity = quantity + 1
  where id = new.variant_id;

  perform pg_catalog.set_config('app.stock_reason', '', true);
  perform pg_catalog.set_config('app.stock_sale_id', '', true);

  return new;
end;
$$;

revoke all on function public.restore_sale_stock()
from public, anon, authenticated;

create or replace function public.guard_sale_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.contact_id is distinct from old.contact_id
    or new.product_id is distinct from old.product_id
    or new.variant_id is distinct from old.variant_id
    or new.value is distinct from old.value
    or new.seller_id is distinct from old.seller_id
    or new.sold_at is distinct from old.sold_at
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

revoke all on function public.guard_sale_update()
from public, anon, authenticated;

create trigger contacts_prepare_insert
before insert on public.contacts
for each row
execute function public.prepare_contact_insert();

create trigger contacts_guard_update
before update on public.contacts
for each row
execute function public.guard_contact_update();

create trigger contacts_set_updated_at
before update on public.contacts
for each row
execute function public.set_updated_at();

create trigger contacts_record_created
after insert on public.contacts
for each row
execute function public.record_contact_created();

create trigger contacts_record_changes
after update on public.contacts
for each row
execute function public.record_contact_changes();

create trigger contacts_audit_row_change
after insert or update or delete on public.contacts
for each row
execute function public.audit_row_change();

create trigger sales_set_updated_at
before update on public.sales
for each row
execute function public.set_updated_at();

create trigger sales_prepare_insert
before insert on public.sales
for each row
execute function public.prepare_sale_insert();

create trigger sales_guard_update
before update on public.sales
for each row
execute function public.guard_sale_update();

create trigger sales_record_insert
after insert on public.sales
for each row
execute function public.record_sale();

create trigger sales_restore_stock
after update of reverted_at on public.sales
for each row
when (old.reverted_at is null and new.reverted_at is not null)
execute function public.restore_sale_stock();

create trigger sales_audit_row_change
after insert or update or delete on public.sales
for each row
execute function public.audit_row_change();

alter table public.contacts enable row level security;
alter table public.contact_tags enable row level security;
alter table public.activities enable row level security;
alter table public.sales enable row level security;

revoke all on type
  public.contact_status,
  public.assignee_kind,
  public.actor_kind,
  public.activity_type
from public, anon, authenticated;

grant usage on type
  public.contact_status,
  public.assignee_kind,
  public.actor_kind,
  public.activity_type
to authenticated, service_role;

revoke all on table
  public.contacts,
  public.contact_tags,
  public.activities,
  public.sales
from public, anon, authenticated;

grant select, insert, update, delete on table public.contacts to authenticated;
grant select, insert, delete on table public.contact_tags to authenticated;
grant select, insert on table public.activities to authenticated;
grant select, insert, update on table public.sales to authenticated;
grant all on table
  public.contacts,
  public.contact_tags,
  public.activities,
  public.sales
to service_role;

create policy contacts_select_visible
on public.contacts
for select
to authenticated
using (
  public.current_role_key() is not null
  and (
    public.has_permission('contacts.view_all')
    or assignee_user_id = auth.uid()
    or assignee_user_id is null
  )
);

create policy contacts_insert_authenticated
on public.contacts
for insert
to authenticated
with check (public.current_role_key() is not null);

create policy contacts_update_visible
on public.contacts
for update
to authenticated
using (
  public.current_role_key() is not null
  and (
    public.has_permission('contacts.view_all')
    or assignee_user_id = auth.uid()
    or assignee_user_id is null
  )
)
with check (
  public.current_role_key() is not null
  and (
    public.has_permission('contacts.view_all')
    or assignee_user_id = auth.uid()
    or assignee_user_id is null
  )
);

create policy contacts_delete_authorized
on public.contacts
for delete
to authenticated
using (public.has_permission('users.manage'));

create policy contact_tags_select_visible
on public.contact_tags
for select
to authenticated
using (public.can_see_contact(contact_id));

create policy contact_tags_insert_visible
on public.contact_tags
for insert
to authenticated
with check (public.can_see_contact(contact_id));

create policy contact_tags_delete_visible
on public.contact_tags
for delete
to authenticated
using (public.can_see_contact(contact_id));

create policy activities_select_visible
on public.activities
for select
to authenticated
using (public.can_see_contact(contact_id));

create policy activities_insert_note
on public.activities
for insert
to authenticated
with check (
  type = 'note'
  and actor_kind = 'user'
  and actor_id = auth.uid()
  and public.can_see_contact(contact_id)
);

create policy sales_select_visible
on public.sales
for select
to authenticated
using (public.can_see_contact(contact_id));

create policy sales_insert_visible
on public.sales
for insert
to authenticated
with check (public.can_see_contact(contact_id));

create policy sales_update_visible
on public.sales
for update
to authenticated
using (public.can_see_contact(contact_id))
with check (public.can_see_contact(contact_id));
