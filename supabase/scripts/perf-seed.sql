begin;

set local statement_timeout = 0;
set local app.message_import = 'on';

do $$
begin
  if not exists (
    select 1
    from public.profiles
    where active and role_key = 'seller'
  ) then
    raise exception 'Performance seed requires an active seller';
  end if;

  if not exists (
    select 1
    from public.pipeline_stages
    where active
      and phase in ('presales', 'sales')
      and (system_kind is null or system_kind not in ('won', 'lost'))
  ) then
    raise exception 'Performance seed requires active pipeline stages';
  end if;

  if not exists (select 1 from public.channels) then
    raise exception 'Performance seed requires a channel';
  end if;
end;
$$;

with seller_pool as (
  select
    profile.id,
    row_number() over (
      order by profile.rr_order nulls last, profile.id
    )::integer as slot
  from public.profiles as profile
  where profile.active
    and profile.role_key = 'seller'
),
stage_pool as (
  select
    stage.id,
    row_number() over (
      order by
        case stage.phase when 'presales' then 1 else 2 end,
        stage.position,
        stage.id
    )::integer as slot
  from public.pipeline_stages as stage
  where stage.active
    and stage.phase in ('presales', 'sales')
    and (
      stage.system_kind is null
      or stage.system_kind not in ('won', 'lost')
    )
),
seller_count as (
  select count(*)::integer as total from seller_pool
),
stage_count as (
  select count(*)::integer as total from stage_pool
),
seed_contacts as (
  select
    seed.number,
    pg_catalog.md5(
      't11.3b/perf/contact/' || seed.number::text
    )::uuid as id,
    (
      select seller.id
      from seller_pool as seller
      where seller.slot = ((seed.number - 1) % seller_count.total) + 1
    ) as assignee_user_id,
    (
      select stage.id
      from stage_pool as stage
      where stage.slot = ((seed.number - 1) % stage_count.total) + 1
    ) as stage_id
  from generate_series(1, 500) as seed(number)
  cross join seller_count
  cross join stage_count
)
insert into public.contacts (
  id,
  name,
  phone_e164,
  city,
  status,
  stage_id,
  assignee_kind,
  assignee_user_id,
  source_type,
  notes
)
select
  seed.id,
  'Perf ' || pg_catalog.lpad(seed.number::text, 4, '0'),
  '+556299000' || pg_catalog.lpad(seed.number::text, 4, '0'),
  'Goiânia',
  'lead',
  seed.stage_id,
  'user',
  seed.assignee_user_id,
  'seeds',
  'perf-seed'
from seed_contacts as seed
on conflict (id) do update
set
  name = excluded.name,
  phone_e164 = excluded.phone_e164,
  city = excluded.city,
  status = excluded.status,
  stage_id = excluded.stage_id,
  assignee_kind = excluded.assignee_kind,
  assignee_user_id = excluded.assignee_user_id,
  source_type = excluded.source_type,
  notes = excluded.notes,
  updated_at = pg_catalog.now();

with seed_contacts as (
  select
    contact.id,
    pg_catalog.md5(
      't11.3b/perf/conversation/' || contact.id::text
    )::uuid as conversation_id
  from public.contacts as contact
  where contact.notes = 'perf-seed'
    and contact.name >= 'Perf 0001'
    and contact.name <= 'Perf 0500'
    and contact.phone_e164 like '+556299000%'
),
channel as (
  select id
  from public.channels
  order by created_at, id
  limit 1
)
insert into public.conversations (
  id,
  channel_id,
  contact_id,
  inbox,
  unread_count
)
select
  seed.conversation_id,
  channel.id,
  seed.id,
  'sales',
  0
from seed_contacts as seed
cross join channel
on conflict (id) do update
set
  channel_id = excluded.channel_id,
  contact_id = excluded.contact_id,
  inbox = excluded.inbox,
  last_message_at = null,
  last_message_preview = null,
  last_message_direction = null,
  updated_at = pg_catalog.now();

with seed_contacts as (
  select
    contact.id,
    contact.assignee_user_id,
    pg_catalog.md5(
      't11.3b/perf/conversation/' || contact.id::text
    )::uuid as conversation_id
  from public.contacts as contact
  where contact.notes = 'perf-seed'
    and contact.name >= 'Perf 0001'
    and contact.name <= 'Perf 0500'
    and contact.phone_e164 like '+556299000%'
),
channel as (
  select id
  from public.channels
  order by created_at, id
  limit 1
),
message_rows as (
  select
    contact.id as contact_id,
    contact.assignee_user_id,
    contact.conversation_id,
    channel.id as channel_id,
    message.number as message_number,
    pg_catalog.md5(
      't11.3b/perf/message/'
      || contact.id::text
      || '/'
      || message.number::text
    )::uuid as id,
    pg_catalog.md5(
      't11.3b/perf/client/'
      || contact.id::text
      || '/'
      || message.number::text
    )::uuid as client_id,
    (
      pg_catalog.now()
      - interval '15 minutes'
      - (
        89 - pg_catalog.floor(
          89.0 * ((message.number - 1) / 10)::numeric / 9
        )::integer
      ) * interval '1 day'
      + ((message.number - 1) % 10) * interval '1 minute'
    ) as message_at,
    case message.number % 2
      when 1 then 'in'::public.message_direction
      else 'out'::public.message_direction
    end as direction,
    case message.number % 2
      when 1 then 'contact'::public.sender_kind
      else 'user'::public.sender_kind
    end as sender_kind,
    case message.number % 2
      when 1 then null::uuid
      else contact.assignee_user_id
    end as sender_user_id,
    case message.number % 2
      when 1 then 'received'::public.message_status
      else 'sent'::public.message_status
    end as status,
    case message.number % 5
      when 0 then 'Olá, tenho interesse na moto e gostaria de saber mais detalhes.'
      when 1 then 'Você pode me informar o preço e as condições para pagamento?'
      when 2 then 'Tenho disponibilidade para visitar a loja nesta semana.'
      when 3 then 'Obrigado pela atenção, vou analisar as opções e retorno em breve.'
      else 'A moto está disponível? Gostaria de conversar sobre uma visita.'
    end as body
  from seed_contacts as contact
  cross join channel
  cross join generate_series(1, 100) as message(number)
)
insert into public.messages (
  id,
  conversation_id,
  channel_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  client_id,
  status,
  wa_timestamp,
  created_at,
  updated_at
)
select
  message.id,
  message.conversation_id,
  message.channel_id,
  message.direction,
  message.sender_kind,
  message.sender_user_id,
  'text',
  message.body,
  message.client_id,
  message.status,
  message.message_at,
  message.message_at,
  message.message_at
from message_rows as message
on conflict (client_id) do nothing;

with seed_contacts as (
  select
    contact.id,
    pg_catalog.md5(
      't11.3b/perf/conversation/' || contact.id::text
    )::uuid as conversation_id
  from public.contacts as contact
  where contact.notes = 'perf-seed'
    and contact.name >= 'Perf 0001'
    and contact.name <= 'Perf 0500'
    and contact.phone_e164 like '+556299000%'
),
latest_messages as (
  select distinct on (message.conversation_id)
    message.conversation_id,
    message.created_at,
    message.body,
    message.direction
  from public.messages as message
  join seed_contacts as seed
    on seed.conversation_id = message.conversation_id
  order by
    message.conversation_id,
    message.created_at desc,
    message.seq desc
)
update public.conversations as conversation
set
  last_message_at = latest.created_at,
  last_message_preview = pg_catalog.left(latest.body, 140),
  last_message_direction = latest.direction,
  updated_at = pg_catalog.now()
from latest_messages as latest
where conversation.id = latest.conversation_id;

commit;

select 'contacts' as table_name, count(*)::bigint as row_count
from public.contacts
union all
select 'conversations', count(*)::bigint
from public.conversations
union all
select 'messages', count(*)::bigint
from public.messages
order by table_name;
