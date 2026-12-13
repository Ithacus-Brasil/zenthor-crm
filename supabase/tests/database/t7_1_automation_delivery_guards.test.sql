begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into auth.users (
  id,
  email,
  raw_app_meta_data,
  raw_user_meta_data
)
values (
  '00000000-0000-0000-0000-000000007041',
  't7-delivery-guard-seller@example.test',
  '{"role":"seller"}',
  '{"full_name":"T7 Delivery Guard Seller"}'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  assignee_kind
)
values (
  '00000000-0000-0000-0000-000000007042',
  'T7 Delivery Guard Contact',
  '+5511987657042',
  'none'
);

insert into public.visits (
  id,
  contact_id,
  seller_id,
  starts_at,
  duration_min,
  status,
  created_by_kind
)
values (
  '00000000-0000-0000-0000-000000007043',
  '00000000-0000-0000-0000-000000007042',
  '00000000-0000-0000-0000-000000007041',
  pg_catalog.now() + interval '1 hour',
  60,
  'scheduled',
  'user'
);

insert into public.channels (
  id,
  provider,
  label,
  status
)
values (
  '00000000-0000-0000-0000-000000007044',
  'baileys',
  'T7 Delivery Guard',
  'connected'
);

insert into public.conversations (
  id,
  channel_id,
  contact_id
)
values (
  '00000000-0000-0000-0000-000000007045',
  '00000000-0000-0000-0000-000000007044',
  '00000000-0000-0000-0000-000000007042'
);

insert into public.scheduled_messages (
  id,
  contact_id,
  conversation_id,
  visit_id,
  code,
  scheduled_for,
  status
)
values (
  '00000000-0000-0000-0000-000000007046',
  '00000000-0000-0000-0000-000000007042',
  '00000000-0000-0000-0000-000000007045',
  '00000000-0000-0000-0000-000000007043',
  'M5',
  pg_catalog.now(),
  'sent'
);

insert into public.messages (
  id,
  channel_id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  client_id,
  status
)
values (
  '00000000-0000-0000-0000-000000007047',
  '00000000-0000-0000-0000-000000007044',
  '00000000-0000-0000-0000-000000007045',
  'out',
  'automation',
  'text',
  'T7 delivery guard test',
  '00000000-0000-0000-0000-000000007046',
  'queued'
);

update public.scheduled_messages
set message_id = '00000000-0000-0000-0000-000000007047'
where id = '00000000-0000-0000-0000-000000007046';

update public.messages
set status = 'failed'
where id = '00000000-0000-0000-0000-000000007047';

select is(
  (
    select status::text
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000007046'
  ),
  'failed',
  'permanent message failure marks its sent automation schedule failed'
);

select is(
  (
    select skip_reason
    from public.scheduled_messages
    where id = '00000000-0000-0000-0000-000000007046'
  ),
  'send_failed',
  'permanent message failure records the send_failed reason'
);

select * from finish();
rollback;
