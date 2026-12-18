create type public.notification_type as enum (
  'handoff',
  'handoff_unassigned',
  'back_in_stock',
  'whatsapp_down',
  'task_due',
  'visit_today'
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_type not null,
  title text not null check (
    pg_catalog.char_length(pg_catalog.btrim(title)) between 1 and 200
  ),
  body text not null default '' check (pg_catalog.char_length(body) <= 500),
  link text check (
    link is null
    or (
      pg_catalog.char_length(link) <= 500
      and link like '/%'
    )
  ),
  contact_id uuid references public.contacts (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  read_at timestamptz
);

create index notifications_user_created_at_idx
on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant all on public.notifications to service_role;

create policy notifications_select_own
on public.notifications
for select
to authenticated
using (user_id = auth.uid());

create policy notifications_update_own
on public.notifications
for update
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

create or replace function public.mark_notifications_read(
  p_ids uuid[] default null
)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.notifications
  set read_at = pg_catalog.now()
  where user_id = auth.uid()
    and read_at is null
    and (p_ids is null or id = any(p_ids))
$$;

revoke all on function public.mark_notifications_read(uuid[])
from public, anon, authenticated;
grant execute on function public.mark_notifications_read(uuid[])
to authenticated;

create or replace function public.pick_round_robin_seller()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_user_id uuid;
  candidate_ids uuid[];
  candidate_position integer;
  selected_user_id uuid;
begin
  select state.last_user_id
  into last_user_id
  from public.round_robin_state as state
  where state.id = 1
  for update;

  select pg_catalog.array_agg(profile.id order by profile.rr_order, profile.id)
  into candidate_ids
  from public.profiles as profile
  where profile.active
    and profile.rr_enabled
    and profile.role_key is not null;

  if coalesce(pg_catalog.cardinality(candidate_ids), 0) = 0 then
    return null;
  end if;

  candidate_position := pg_catalog.array_position(candidate_ids, last_user_id);
  if candidate_position is null
    or candidate_position = pg_catalog.cardinality(candidate_ids)
  then
    candidate_position := 1;
  else
    candidate_position := candidate_position + 1;
  end if;

  selected_user_id := candidate_ids[candidate_position];

  update public.round_robin_state
  set last_user_id = selected_user_id,
      updated_at = pg_catalog.now()
  where id = 1;

  return selected_user_id;
end;
$$;

revoke all on function public.pick_round_robin_seller()
from public, anon, authenticated;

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
  normalized_city text;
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

  normalized_city := pg_catalog.translate(
    pg_catalog.lower(pg_catalog.btrim(contact_record.city)),
    'áàâãäéèêëíìîïóòôõöúùûüç',
    'aaaaaeeeeiiiiooooouuuuc'
  );

  if not exists (
    select 1
    from public.ai_settings as settings
    cross join lateral pg_catalog.unnest(settings.visit_cities)
      as configured_city(value)
    where pg_catalog.translate(
      pg_catalog.lower(pg_catalog.btrim(configured_city.value)),
      'áàâãäéèêëíìîïóòôõöúùûüç',
      'aaaaaeeeeiiiiooooouuuuc'
    ) = normalized_city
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

create or replace function public.handoff_contact(
  p_conversation_id uuid,
  p_reason text,
  p_qualification_complete boolean,
  p_transition_client_id uuid
)
returns table (
  seller_id uuid,
  seller_name text,
  transition_message_id uuid,
  already_handed_off boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_record public.conversations%rowtype;
  contact_record public.contacts%rowtype;
  contact_stage_phase public.pipeline_phase;
  sales_stage_id uuid;
  selected_seller_id uuid;
  seller_full_name text;
  selected_seller_name text;
  transition_id uuid;
  handoff_template text;
  store_name text;
  transition_body text;
  name_value text;
  reason_label text;
  notification_body text;
  notification_title text;
begin
  perform pg_catalog.set_config('app.actor_kind', 'ai', true);

  if p_reason is null or p_reason not in (
    'qualified',
    'human_request',
    'visit_scheduled',
    'negotiation',
    'cannot_answer',
    'price_question',
    'other_city',
    'other'
  ) then
    raise exception using
      errcode = '22023',
      message = 'invalid_reason';
  end if;

  select conversation.*
  into conversation_record
  from public.conversations as conversation
  where conversation.id = p_conversation_id
  for update;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'conversation_not_found';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = conversation_record.contact_id
  for update;

  if not found then
    raise exception using
      errcode = '22023',
      message = 'contact_not_found';
  end if;

  if contact_record.handoff_at is not null
    and (
      contact_record.assignee_kind = 'user'::public.assignee_kind
      or conversation_record.ai_paused
    )
  then
    select profile.full_name
    into seller_full_name
    from public.profiles as profile
    where profile.id = contact_record.assignee_user_id;

    selected_seller_name := coalesce(
      nullif(
        pg_catalog.split_part(
          pg_catalog.regexp_replace(
            pg_catalog.btrim(seller_full_name),
            '[[:space:]]+',
            ' ',
            'g'
          ),
          ' ',
          1
        ),
        ''
      ),
      'um vendedor'
    );

    return query
    select
      contact_record.assignee_user_id,
      selected_seller_name,
      null::uuid,
      true;
    return;
  end if;

  select visit.seller_id
  into selected_seller_id
  from public.visits as visit
  where visit.contact_id = contact_record.id
    and visit.status = 'scheduled'::public.visit_status
    and visit.created_by_kind = 'ai'::public.visit_created_by_kind
  limit 1;

  if selected_seller_id is null
    and contact_record.assignee_kind = 'user'::public.assignee_kind
    and exists (
      select 1
      from public.profiles as profile
      where profile.id = contact_record.assignee_user_id
        and profile.active
    )
  then
    selected_seller_id := contact_record.assignee_user_id;
  end if;

  if selected_seller_id is null then
    selected_seller_id := public.pick_round_robin_seller();
  end if;

  if selected_seller_id is not null then
    select profile.full_name
    into seller_full_name
    from public.profiles as profile
    where profile.id = selected_seller_id;

    selected_seller_name := coalesce(
      nullif(
        pg_catalog.split_part(
          pg_catalog.regexp_replace(
            pg_catalog.btrim(seller_full_name),
            '[[:space:]]+',
            ' ',
            'g'
          ),
          ' ',
          1
        ),
        ''
      ),
      'um vendedor'
    );
  else
    selected_seller_name := 'um vendedor';
  end if;

  select stage.phase
  into contact_stage_phase
  from public.pipeline_stages as stage
  where stage.id = contact_record.stage_id;

  if contact_record.stage_id is null
    or contact_stage_phase = 'presales'::public.pipeline_phase
  then
    select stage.id
    into sales_stage_id
    from public.pipeline_stages as stage
    where stage.phase = 'sales'::public.pipeline_phase
      and stage.active
      and stage.system_kind is distinct from 'won'::public.stage_system_kind
      and stage.system_kind is distinct from 'lost'::public.stage_system_kind
    order by stage.position, stage.id
    limit 1;

    if sales_stage_id is null then
      raise exception using
        errcode = '22023',
        message = 'sales_stage_missing';
    end if;
  end if;

  update public.contacts as contact
  set qualification_incomplete = not p_qualification_complete,
      handoff_at = pg_catalog.now(),
      assignee_kind = case
        when selected_seller_id is null then 'none'::public.assignee_kind
        else 'user'::public.assignee_kind
      end,
      assignee_user_id = selected_seller_id,
      stage_id = coalesce(sales_stage_id, contact.stage_id)
  where contact.id = contact_record.id;

  update public.conversations as conversation
  set ai_paused = true
  where conversation.id = conversation_record.id;

  insert into public.messages (
    conversation_id,
    channel_id,
    direction,
    sender_kind,
    type,
    body,
    status
  )
  values (
    conversation_record.id,
    conversation_record.channel_id,
    'out'::public.message_direction,
    'system'::public.sender_kind,
    'text'::public.message_type,
    case
      when selected_seller_id is null
        then 'A IA passou a conversa. Nenhum vendedor no rodízio.'
      else 'A IA passou a conversa para ' || selected_seller_name || '.'
    end,
    'sent'::public.message_status
  );

  if not contact_record.opt_out
    and conversation_record.inbox = 'sales'::public.inbox_kind
  then
    select settings.handoff_message, store.store_name
    into handoff_template, store_name
    from public.ai_settings as settings
    cross join public.store_settings as store
    where settings.id = 1
      and store.id = 1;

    transition_body := handoff_template;
    name_value := pg_catalog.split_part(
      pg_catalog.regexp_replace(
        pg_catalog.btrim(coalesce(contact_record.name, '')),
        '[[:space:]]+',
        ' ',
        'g'
      ),
      ' ',
      1
    );

    if name_value <> '' then
      transition_body := pg_catalog.replace(
        transition_body,
        '{name}',
        name_value
      );
    end if;

    transition_body := pg_catalog.replace(
      transition_body,
      '{seller_name}',
      selected_seller_name
    );

    if pg_catalog.btrim(coalesce(store_name, '')) <> '' then
      transition_body := pg_catalog.replace(
        transition_body,
        '{store_name}',
        pg_catalog.btrim(store_name)
      );
    end if;

    insert into public.messages (
      conversation_id,
      channel_id,
      direction,
      sender_kind,
      type,
      body,
      status,
      client_id
    )
    values (
      conversation_record.id,
      conversation_record.channel_id,
      'out'::public.message_direction,
      'ai'::public.sender_kind,
      'text'::public.message_type,
      transition_body,
      'queued'::public.message_status,
      p_transition_client_id
    )
    on conflict (client_id) do nothing
    returning id into transition_id;
  end if;

  insert into public.activities (
    contact_id,
    type,
    payload,
    actor_kind,
    actor_id
  )
  values (
    contact_record.id,
    'ai_handoff'::public.activity_type,
    pg_catalog.jsonb_build_object(
      'conversation_id', conversation_record.id,
      'reason', p_reason,
      'qualification_complete', p_qualification_complete,
      'seller_id', selected_seller_id
    ),
    'ai'::public.actor_kind,
    null
  );

  reason_label := case p_reason
    when 'qualified' then 'Qualificação completa'
    when 'human_request' then 'Pediu para falar com um vendedor'
    when 'visit_scheduled' then 'Visita agendada'
    when 'negotiation' then 'Quer negociar condições'
    when 'cannot_answer' then 'A IA não soube responder'
    when 'price_question' then 'Perguntou o preço'
    when 'other_city' then 'Mora em outra cidade'
    else 'Outro motivo'
  end;
  notification_body := reason_label || case
    when p_qualification_complete then ''
    else ' · qualificação incompleta'
  end;

  if selected_seller_id is not null then
    notification_title := 'Novo lead da IA: ' || coalesce(
      contact_record.name,
      contact_record.phone_e164,
      'contato'
    );

    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link,
      contact_id
    )
    values (
      selected_seller_id,
      'handoff'::public.notification_type,
      notification_title,
      notification_body,
      '/conversas?c=' || conversation_record.id::text,
      contact_record.id
    );
  else
    notification_title := 'Lead da IA sem vendedor: ' || coalesce(
      contact_record.name,
      contact_record.phone_e164,
      'contato'
    );

    insert into public.notifications (
      user_id,
      type,
      title,
      body,
      link,
      contact_id
    )
    select
      profile.id,
      'handoff_unassigned'::public.notification_type,
      notification_title,
      notification_body,
      '/conversas?c=' || conversation_record.id::text,
      contact_record.id
    from public.profiles as profile
    where profile.active
      and exists (
        select 1
        from public.role_permissions as permission
        where permission.role_key = profile.role_key
          and permission.permission_key = 'contacts.reassign'
      );
  end if;

  return query
  select
    selected_seller_id,
    selected_seller_name,
    transition_id,
    false;
end;
$$;

revoke all on function public.handoff_contact(uuid, text, boolean, uuid)
from public, anon, authenticated;
grant execute on function public.handoff_contact(uuid, text, boolean, uuid)
to service_role;

do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
      and not puballtables
  )
    and not exists (
      select 1
      from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'notifications'
    )
  then
    execute 'alter publication supabase_realtime add table public.notifications';
  end if;
end;
$$;
