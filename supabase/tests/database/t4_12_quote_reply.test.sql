begin;

select plan(3);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values (
  'f7300000-0000-4000-8000-000000001201',
  'quote-reply-owner@example.test',
  '{"role":"seller"}',
  '{"full_name":"Quote Reply Owner"}'
);

insert into public.contacts (id)
values
  ('f7300000-0000-4000-8000-000000001301'),
  ('f7300000-0000-4000-8000-000000001302');

insert into public.conversations (id, channel_id, contact_id)
select conversation.id, channel.id, conversation.contact_id
from (
  values
    (
      'f7310000-0000-4000-8000-000000001201'::uuid,
      'f7300000-0000-4000-8000-000000001301'::uuid
    ),
    (
      'f7310000-0000-4000-8000-000000001202'::uuid,
      'f7300000-0000-4000-8000-000000001302'::uuid
    )
) as conversation(id, contact_id)
cross join lateral (
  select id
  from public.channels
  where label = 'WhatsApp principal'
  limit 1
) as channel;

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status
)
values
  (
    'f7320000-0000-4000-8000-000000001201',
    'f7310000-0000-4000-8000-000000001201',
    'in',
    'contact',
    'text',
    'Quoted message',
    'received'
  ),
  (
    'f7320000-0000-4000-8000-000000001202',
    'f7310000-0000-4000-8000-000000001202',
    'in',
    'contact',
    'text',
    'Other conversation',
    'received'
  );

select lives_ok(
  $$
    insert into public.messages (
      id,
      conversation_id,
      direction,
      sender_kind,
      sender_user_id,
      type,
      body,
      quoted_message_id,
      status
    )
    values (
      'f7320000-0000-4000-8000-000000001203',
      'f7310000-0000-4000-8000-000000001201',
      'out',
      'user',
      'f7300000-0000-4000-8000-000000001201',
      'text',
      'Reply',
      'f7320000-0000-4000-8000-000000001201',
      'queued'
    )
  $$,
  'same-conversation quote is accepted'
);

select throws_ok(
  $$
    insert into public.messages (
      id,
      conversation_id,
      direction,
      sender_kind,
      sender_user_id,
      type,
      body,
      quoted_message_id,
      status
    )
    values (
      'f7320000-0000-4000-8000-000000001204',
      'f7310000-0000-4000-8000-000000001201',
      'out',
      'user',
      'f7300000-0000-4000-8000-000000001201',
      'text',
      'Invalid reply',
      'f7320000-0000-4000-8000-000000001202',
      'queued'
    )
  $$,
  '22023',
  null,
  'cross-conversation quote is rejected'
);

select lives_ok(
  $$
    insert into public.messages (
      id,
      conversation_id,
      direction,
      sender_kind,
      sender_user_id,
      type,
      body,
      quoted_message_id,
      status
    )
    values (
      'f7320000-0000-4000-8000-000000001205',
      'f7310000-0000-4000-8000-000000001201',
      'out',
      'user',
      'f7300000-0000-4000-8000-000000001201',
      'text',
      'Unquoted reply',
      null,
      'queued'
    )
  $$,
  'null quote is accepted'
);

select * from finish();
rollback;
