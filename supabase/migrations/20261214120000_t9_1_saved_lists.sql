create or replace function public.normalize_city_name(p_city text)
returns text
language sql
immutable
set search_path = ''
as $$
  select pg_catalog.translate(
    pg_catalog.lower(pg_catalog.btrim(p_city)),
    'áàâãäéèêëíìîïóòôõöúùûüç',
    'aaaaaeeeeiiiiooooouuuuc'
  )
$$;

revoke all on function public.normalize_city_name(text)
from public, anon;
grant execute on function public.normalize_city_name(text)
to authenticated, service_role;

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

create or replace function public.saved_list_filters_valid(p_filters jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  filter_key text;
  filter_value jsonb;
  item jsonb;
  item_text text;
  date_from date;
  date_to date;
  has_relative boolean;
  has_from boolean;
  has_to boolean;
begin
  if p_filters is null or pg_catalog.jsonb_typeof(p_filters) <> 'object' then
    return false;
  end if;

  for filter_key in
    select pg_catalog.jsonb_object_keys(p_filters)
  loop
    if filter_key not in (
      'lost_reason_ids',
      'product_ids',
      'cities',
      'source_types',
      'source_detail_ids',
      'assignee_ids',
      'tag_ids',
      'stage_ids',
      'date_field',
      'relative_days',
      'from',
      'to'
    ) then
      return false;
    end if;
  end loop;

  for filter_key, filter_value in
    select key, value
    from pg_catalog.jsonb_each(p_filters)
  loop
    if filter_key in (
      'lost_reason_ids',
      'product_ids',
      'cities',
      'source_types',
      'source_detail_ids',
      'assignee_ids',
      'tag_ids',
      'stage_ids'
    ) then
      if pg_catalog.jsonb_typeof(filter_value) <> 'array' then
        return false;
      end if;

      for item in
        select value
        from pg_catalog.jsonb_array_elements(filter_value) as element(value)
      loop
        if pg_catalog.jsonb_typeof(item) <> 'string' then
          return false;
        end if;
        item_text := item #>> '{}';

        if filter_key in (
          'lost_reason_ids',
          'product_ids',
          'source_detail_ids',
          'tag_ids'
        ) and item_text !~
          '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then
          return false;
        end if;

        if filter_key = 'stage_ids'
          and item_text <> 'none'
          and item_text !~
            '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then
          return false;
        end if;

        if filter_key = 'cities' and pg_catalog.btrim(item_text) = '' then
          return false;
        end if;

        if filter_key = 'source_types'
          and item_text not in ('seeds', 'nets', 'spears')
        then
          return false;
        end if;

        if filter_key = 'assignee_ids'
          and item_text not in ('none', 'ai')
          and item_text !~
            '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then
          return false;
        end if;
      end loop;
    elsif filter_key = 'date_field' then
      if pg_catalog.jsonb_typeof(filter_value) <> 'string'
        or filter_value #>> '{}' not in (
          'lost_at',
          'created_at',
          'last_inbound_at'
        )
      then
        return false;
      end if;
    elsif filter_key in ('from', 'to') then
      item_text := filter_value #>> '{}';
      if pg_catalog.jsonb_typeof(filter_value) <> 'string'
        or item_text !~ '^\d{4}-\d{2}-\d{2}$'
      then
        return false;
      end if;
      if filter_key = 'from' then
        date_from := item_text::date;
      else
        date_to := item_text::date;
      end if;
    elsif filter_key = 'relative_days' then
      if pg_catalog.jsonb_typeof(filter_value) <> 'number'
        or (filter_value #>> '{}') !~ '^[0-9]+$'
        or (filter_value #>> '{}')::integer not between 1 and 3650
      then
        return false;
      end if;
    end if;
  end loop;

  has_relative := p_filters ? 'relative_days';
  has_from := p_filters ? 'from';
  has_to := p_filters ? 'to';
  if p_filters ? 'date_field' then
    if has_relative = has_from or has_from <> has_to then
      return false;
    end if;
    if has_from and date_from > date_to then
      return false;
    end if;
  elsif has_relative or has_from or has_to then
    return false;
  end if;

  return true;
exception
  when others then
    return false;
end;
$$;

revoke all on function public.saved_list_filters_valid(jsonb)
from public, anon;
grant execute on function public.saved_list_filters_valid(jsonb)
to authenticated, service_role;

create table public.saved_lists (
  id uuid primary key default gen_random_uuid(),
  name text not null check (
    pg_catalog.char_length(pg_catalog.btrim(name)) between 1 and 80
  ),
  owner_id uuid not null default auth.uid()
    references public.profiles (id) on delete cascade,
  shared boolean not null default false,
  filters jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint saved_lists_filters_valid
    check (public.saved_list_filters_valid(filters))
);

create index saved_lists_owner_id_idx on public.saved_lists (owner_id);
create index saved_lists_shared_name_idx
on public.saved_lists (shared, name);

create trigger saved_lists_set_updated_at
before update on public.saved_lists
for each row
execute function public.set_updated_at();

create trigger saved_lists_audit_row_change
after insert or update or delete on public.saved_lists
for each row
execute function public.audit_row_change();

create or replace function public.saved_lists_check_share_permission()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.shared
    and (tg_op = 'INSERT' or not old.shared)
    and not public.has_permission('contacts.view_all')
  then
    raise exception using
      errcode = '42501',
      message = 'Sharing saved lists requires contacts.view_all';
  end if;

  return new;
end;
$$;

revoke all on function public.saved_lists_check_share_permission()
from public, anon, authenticated;

create trigger saved_lists_check_share_permission
before insert or update of shared on public.saved_lists
for each row
execute function public.saved_lists_check_share_permission();

alter table public.saved_lists enable row level security;

revoke all on table public.saved_lists from public, anon, authenticated;
grant select, insert, update, delete on table public.saved_lists
to authenticated;
grant all on table public.saved_lists to service_role;

create policy saved_lists_select_visible
on public.saved_lists
for select
to authenticated
using (owner_id = auth.uid() or shared);

create policy saved_lists_insert_owner
on public.saved_lists
for insert
to authenticated
with check (owner_id = auth.uid());

create policy saved_lists_update_owner
on public.saved_lists
for update
to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

create policy saved_lists_delete_owner
on public.saved_lists
for delete
to authenticated
using (owner_id = auth.uid());

create or replace function public.list_contacts(p_filters jsonb)
returns setof public.contacts
language sql
stable
security invoker
set search_path = ''
as $$
  with input as materialized (
    select coalesce(p_filters, '{}'::jsonb) as filters
    where public.saved_list_filters_valid(
      coalesce(p_filters, '{}'::jsonb)
    )
  ),
  bounds as materialized (
    select
      input.filters,
      input.filters ->> 'date_field' as date_field,
      (input.filters ->> 'relative_days')::integer as relative_days,
      case when input.filters ? 'from' then
        (input.filters ->> 'from')::date::timestamp
          at time zone 'America/Sao_Paulo'
      end as range_start,
      case when input.filters ? 'to' then
        ((input.filters ->> 'to')::date + 1)::timestamp
          at time zone 'America/Sao_Paulo'
      end as range_end
    from input
  )
  select contact.*
  from public.contacts as contact
  cross join bounds
  where not contact.opt_out
    and (
      not (bounds.filters ? 'lost_reason_ids')
      or contact.lost_reason_id in (
        select value::uuid
        from pg_catalog.jsonb_array_elements_text(
          bounds.filters -> 'lost_reason_ids'
        ) as values_list(value)
      )
    )
    and (
      not (bounds.filters ? 'product_ids')
      or contact.model_interest_id in (
        select value::uuid
        from pg_catalog.jsonb_array_elements_text(
          bounds.filters -> 'product_ids'
        ) as values_list(value)
      )
    )
    and (
      not (bounds.filters ? 'cities')
      or exists (
        select 1
        from pg_catalog.jsonb_array_elements_text(bounds.filters -> 'cities')
          as values_list(value)
        where public.normalize_city_name(contact.city) like
          '%' || pg_catalog.replace(
            pg_catalog.replace(
              pg_catalog.replace(
                public.normalize_city_name(values_list.value),
                E'\\',
                E'\\\\'
              ),
              '%',
              E'\\%'
            ),
            '_',
            E'\\_'
          ) || '%'
          escape E'\\'
      )
    )
    and (
      not (bounds.filters ? 'source_types')
      or contact.source_type::text in (
        select value
        from pg_catalog.jsonb_array_elements_text(
          bounds.filters -> 'source_types'
        )
          as values_list(value)
      )
    )
    and (
      not (bounds.filters ? 'source_detail_ids')
      or contact.source_detail_id in (
        select value::uuid
        from pg_catalog.jsonb_array_elements_text(
          bounds.filters -> 'source_detail_ids'
        ) as values_list(value)
      )
    )
    and (
      not (bounds.filters ? 'assignee_ids')
      or (
        'none' in (
          select value
          from pg_catalog.jsonb_array_elements_text(
            bounds.filters -> 'assignee_ids'
          ) as values_list(value)
        )
        and contact.assignee_kind = 'none'::public.assignee_kind
      )
      or (
        'ai' in (
          select value
          from pg_catalog.jsonb_array_elements_text(
            bounds.filters -> 'assignee_ids'
          ) as values_list(value)
        )
        and contact.assignee_kind = 'ai'::public.assignee_kind
      )
      or contact.assignee_user_id::text in (
        select value
        from pg_catalog.jsonb_array_elements_text(
          bounds.filters -> 'assignee_ids'
        ) as values_list(value)
        where value not in ('none', 'ai')
      )
    )
    and (
      not (bounds.filters ? 'tag_ids')
      or exists (
        select 1
        from public.contact_tags as contact_tag
        where contact_tag.contact_id = contact.id
          and contact_tag.tag_id in (
            select value::uuid
            from pg_catalog.jsonb_array_elements_text(
              bounds.filters -> 'tag_ids'
            ) as values_list(value)
          )
      )
    )
    and (
      not (bounds.filters ? 'stage_ids')
      or (
        contact.stage_id is null
        and 'none' in (
          select value
          from pg_catalog.jsonb_array_elements_text(
            bounds.filters -> 'stage_ids'
          ) as values_list(value)
        )
      )
      or contact.stage_id in (
        select value::uuid
        from pg_catalog.jsonb_array_elements_text(
          bounds.filters -> 'stage_ids'
        ) as values_list(value)
        where value <> 'none'
      )
    )
    and (
      bounds.date_field is null
      or case bounds.date_field
        when 'lost_at' then
          (bounds.relative_days is null or contact.lost_at >=
            pg_catalog.now() - pg_catalog.make_interval(
              days => bounds.relative_days
            ))
          and (bounds.range_start is null
            or contact.lost_at >= bounds.range_start)
          and (bounds.range_end is null
            or contact.lost_at < bounds.range_end)
        when 'created_at' then
          (bounds.relative_days is null or contact.created_at >=
            pg_catalog.now() - pg_catalog.make_interval(
              days => bounds.relative_days
            ))
          and (bounds.range_start is null
            or contact.created_at >= bounds.range_start)
          and (bounds.range_end is null
            or contact.created_at < bounds.range_end)
        when 'last_inbound_at' then
          (bounds.relative_days is null or contact.last_inbound_at >=
            pg_catalog.now() - pg_catalog.make_interval(
              days => bounds.relative_days
            ))
          and (bounds.range_start is null
            or contact.last_inbound_at >= bounds.range_start)
          and (bounds.range_end is null
            or contact.last_inbound_at < bounds.range_end)
        else false
      end
    )
  order by
    contact.recovery_date asc nulls last,
    contact.lost_at asc nulls last,
    contact.updated_at desc,
    contact.id;
$$;

revoke all on function public.list_contacts(jsonb)
from public, anon, authenticated;
grant execute on function public.list_contacts(jsonb) to authenticated;
