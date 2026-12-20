alter table public.contacts
  add column in_goiania boolean,
  add column purchase_type text
    constraint contacts_purchase_type_valid
    check (purchase_type in ('own_use', 'resale', 'wholesale', 'rental')),
  add column payment_interest text[] not null default '{}'
    constraint contacts_payment_interest_valid
    check (payment_interest <@ array['pix', 'credit_card', 'financing', 'other']::text[]),
  add column color_interest text
    constraint contacts_color_interest_length
    check (pg_catalog.char_length(color_interest) <= 60),
  add column usage text
    constraint contacts_usage_valid
    check (usage in ('work', 'leisure', 'both')),
  add column daily_distance_km integer
    constraint contacts_daily_distance_km_valid
    check (daily_distance_km between 0 and 1000);

comment on column public.contacts.in_goiania
is 'Whether the customer is or can be in Goiânia.';
comment on column public.contacts.purchase_type
is 'Customer purchase intent.';
comment on column public.contacts.payment_interest
is 'Payment methods the customer expressed interest in.';
comment on column public.contacts.color_interest
is 'Customer-requested color.';
comment on column public.contacts.usage
is 'Intended use of the vehicle.';
comment on column public.contacts.daily_distance_km
is 'Customer-reported daily distance in kilometers.';

create or replace function public.clear_contact_slots_on_anonymize()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.anonymized_at is null and new.anonymized_at is not null then
    new.in_goiania := null;
    new.purchase_type := null;
    new.payment_interest := '{}';
    new.color_interest := null;
    new.usage := null;
    new.daily_distance_km := null;
  end if;

  if old.anonymized_at is not null and (
    new.in_goiania is distinct from old.in_goiania
    or new.purchase_type is distinct from old.purchase_type
    or new.payment_interest is distinct from old.payment_interest
    or new.color_interest is distinct from old.color_interest
    or new.usage is distinct from old.usage
    or new.daily_distance_km is distinct from old.daily_distance_km
  ) then
    raise exception using
      errcode = '23514',
      message = 'Anonymized contact identity cannot be changed';
  end if;

  return new;
end;
$$;

revoke all on function public.clear_contact_slots_on_anonymize()
from public, anon, authenticated;

create trigger contacts_clear_slots_on_anonymize
before update on public.contacts
for each row
execute function public.clear_contact_slots_on_anonymize();

create or replace function public.ai_schedule_visit(
  p_contact_id uuid,
  p_starts_at timestamptz,
  p_product_id uuid default null
)
returns table (
  visit_id uuid,
  starts_at timestamptz,
  seller_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  contact_stage_kind public.stage_system_kind;
  visit_stage_id uuid;
  selected_seller_id uuid;
  created_visit_id uuid;
  send_reminder_m6 boolean;
begin
  perform pg_catalog.set_config('app.actor_kind', 'ai', true);

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = p_contact_id
  for update;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'contact_not_found';
  end if;

  select stage.system_kind
  into contact_stage_kind
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_stage_kind in (
    'won'::public.stage_system_kind,
    'lost'::public.stage_system_kind
  ) then
    raise exception using
      errcode = '22023',
      message = 'contact_closed';
  end if;

  if contact_record.in_goiania is not true then
    if contact_record.city is null
      or pg_catalog.btrim(contact_record.city) = ''
    then
      raise exception using
        errcode = '22023',
        message = 'city_unknown';
    end if;

    if not exists (
      select 1
      from public.ai_settings as settings
      cross join lateral pg_catalog.unnest(settings.visit_cities)
        as configured_city(value)
      where public.normalize_city_name(configured_city.value)
        = public.normalize_city_name(contact_record.city)
    ) then
      raise exception using
        errcode = '22023',
        message = 'other_city';
    end if;
  end if;

  if p_starts_at is null or p_starts_at <= pg_catalog.now() then
    raise exception using
      errcode = '22023',
      message = 'in_past';
  end if;

  if public.visit_fits_opening_hours(p_starts_at, 60) is not true then
    raise exception using
      errcode = '22023',
      message = 'outside_opening_hours';
  end if;

  if exists (
    select 1
    from public.visits as visit
    where visit.contact_id = p_contact_id
      and visit.status = 'scheduled'::public.visit_status
  ) then
    raise exception using
      errcode = '22023',
      message = 'already_scheduled';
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
      message = 'product_inactive';
  end if;

  if contact_record.assignee_kind = 'user'::public.assignee_kind
    and exists (
      select 1
      from public.profiles as profile
      where profile.id = contact_record.assignee_user_id
        and profile.active
    )
  then
    selected_seller_id := contact_record.assignee_user_id;
  else
    selected_seller_id := public.pick_round_robin_seller();
  end if;

  if selected_seller_id is null then
    raise exception using
      errcode = '22023',
      message = 'no_seller';
  end if;

  select stage.id
  into visit_stage_id
  from public.pipeline_stages as stage
  where stage.system_kind = 'visit_scheduled'::public.stage_system_kind
    and stage.active;

  if visit_stage_id is null then
    raise exception using
      errcode = '22023',
      message = 'visit_stage_missing';
  end if;

  select coalesce(message.enabled, false)
  into send_reminder_m6
  from public.automation_messages as message
  where message.code = 'M6'::public.automation_code;
  send_reminder_m6 := coalesce(send_reminder_m6, false);

  insert into public.visits (
    contact_id,
    seller_id,
    product_id,
    starts_at,
    duration_min,
    created_by_kind,
    created_by,
    send_reminder_m6
  )
  values (
    p_contact_id,
    selected_seller_id,
    p_product_id,
    p_starts_at,
    60,
    'ai'::public.visit_created_by_kind,
    null,
    send_reminder_m6
  )
  returning id into created_visit_id;

  if contact_record.stage_id is distinct from visit_stage_id then
    update public.contacts
    set stage_id = visit_stage_id
    where id = p_contact_id;
  end if;

  perform public.add_visit_scheduled_messages(
    created_visit_id,
    p_contact_id,
    p_starts_at,
    pg_catalog.now(),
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
      'visit_id', created_visit_id,
      'starts_at', p_starts_at,
      'seller_id', selected_seller_id,
      'product_id', p_product_id,
      'send_reminder_m6', send_reminder_m6
    ),
    'ai'::public.actor_kind,
    null
  );

  return query
  select created_visit_id, p_starts_at, selected_seller_id;
end;
$$;

revoke all on function public.ai_schedule_visit(uuid, timestamptz, uuid)
from public, anon, authenticated;
grant execute on function public.ai_schedule_visit(uuid, timestamptz, uuid)
to service_role;
