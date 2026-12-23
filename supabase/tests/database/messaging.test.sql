begin;

select plan(78);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7200000-0000-4000-8000-000000000001',
    'messaging-seller-a@example.test',
    '{"role":"seller"}',
    '{"full_name":"Messaging Seller A"}'
  ),
  (
    'f7200000-0000-4000-8000-000000000002',
    'messaging-seller-b@example.test',
    '{"role":"seller"}',
    '{"full_name":"Messaging Seller B"}'
  ),
  (
    'f7200000-0000-4000-8000-000000000003',
    'messaging-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Messaging Manager"}'
  ),
  (
    'f7200000-0000-4000-8000-000000000004',
    'messaging-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Messaging Admin"}'
  );

insert into public.contacts (id, name, assignee_kind, assignee_user_id)
values
  (
    'f7200000-0000-4000-8000-000000000101',
    'Messaging Own Contact',
    'user',
    'f7200000-0000-4000-8000-000000000001'
  ),
  (
    'f7200000-0000-4000-8000-000000000102',
    'Messaging Other Contact',
    'user',
    'f7200000-0000-4000-8000-000000000002'
  ),
  (
    'f7200000-0000-4000-8000-000000000103',
    'Messaging Unassigned Contact',
    'none',
    null
  ),
  (
    'f7200000-0000-4000-8000-000000000104',
    'Messaging Trigger Contact',
    'user',
    'f7200000-0000-4000-8000-000000000001'
  ),
  (
    'f7200000-0000-4000-8000-000000000105',
    'Messaging AI Response Contact',
    'user',
    'f7200000-0000-4000-8000-000000000001'
  ),
  (
    'f7200000-0000-4000-8000-000000000106',
    'Messaging User Response Contact',
    'user',
    'f7200000-0000-4000-8000-000000000001'
  ),
  (
    'f7200000-0000-4000-8000-000000000107',
    'Messaging New Conversation Contact',
    'user',
    'f7200000-0000-4000-8000-000000000001'
  );

insert into public.conversations (id, channel_id, contact_id)
select conversation.id, channel.id, conversation.contact_id
from (
  values
    (
      'f7210000-0000-4000-8000-000000000001'::uuid,
      'f7200000-0000-4000-8000-000000000101'::uuid
    ),
    (
      'f7210000-0000-4000-8000-000000000002'::uuid,
      'f7200000-0000-4000-8000-000000000102'::uuid
    ),
    (
      'f7210000-0000-4000-8000-000000000003'::uuid,
      'f7200000-0000-4000-8000-000000000103'::uuid
    ),
    (
      'f7210000-0000-4000-8000-000000000004'::uuid,
      'f7200000-0000-4000-8000-000000000104'::uuid
    ),
    (
      'f7210000-0000-4000-8000-000000000005'::uuid,
      'f7200000-0000-4000-8000-000000000105'::uuid
    ),
    (
      'f7210000-0000-4000-8000-000000000006'::uuid,
      'f7200000-0000-4000-8000-000000000106'::uuid
    )
) as conversation(id, contact_id)
cross join lateral (
  select id
  from public.channels
  where label = 'WhatsApp principal'
) as channel;

update public.conversations
set ai_paused = true
where id = 'f7210000-0000-4000-8000-000000000001';

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status,
  imported
)
values
  (
    'f7220000-0000-4000-8000-000000000001',
    'f7210000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7200000-0000-4000-8000-000000000001',
    'text',
    'Own message',
    'sent',
    true
  ),
  (
    'f7220000-0000-4000-8000-000000000002',
    'f7210000-0000-4000-8000-000000000002',
    'in',
    'contact',
    null,
    'text',
    'Other seller message',
    'received',
    false
  ),
  (
    'f7220000-0000-4000-8000-000000000003',
    'f7210000-0000-4000-8000-000000000003',
    'in',
    'contact',
    null,
    'text',
    'Unassigned message',
    'received',
    false
  );

update public.conversations
set unread_count = 7
where id = 'f7210000-0000-4000-8000-000000000001';

insert into public.quick_replies (id, shortcut, title, body)
values (
  'f7230000-0000-4000-8000-000000000001',
  'ola',
  'Boas-vindas',
  'Olá, {name}!'
);

select has_table('public', 'channels', 'channels table exists');
select has_table(
  'public',
  'channel_auth_state',
  'channel auth state table exists'
);
select has_table(
  'public',
  'channel_commands',
  'channel commands table exists'
);
select has_table('public', 'conversations', 'conversations table exists');
select has_table('public', 'messages', 'messages table exists');
select has_table('public', 'quick_replies', 'quick replies table exists');
select is(
  (select count(*)::integer from public.channels),
  1,
  'one WhatsApp channel is seeded'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7200000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select results_eq(
  $$
    select id
    from public.conversations
    where id in (
      'f7210000-0000-4000-8000-000000000001',
      'f7210000-0000-4000-8000-000000000002',
      'f7210000-0000-4000-8000-000000000003'
    )
    order by id
  $$,
  $$
    values
      ('f7210000-0000-4000-8000-000000000001'::uuid),
      ('f7210000-0000-4000-8000-000000000003'::uuid)
  $$,
  'seller reads own and unassigned conversations only'
);

select results_eq(
  $$
    select conversation_id
    from public.messages
    where conversation_id in (
      'f7210000-0000-4000-8000-000000000001',
      'f7210000-0000-4000-8000-000000000002',
      'f7210000-0000-4000-8000-000000000003'
    )
    order by conversation_id
  $$,
  $$
    values
      ('f7210000-0000-4000-8000-000000000001'::uuid),
      ('f7210000-0000-4000-8000-000000000003'::uuid)
  $$,
  'seller reads own and unassigned messages only'
);

select is(
  (
    select count(*)
    from public.conversations
    where id = 'f7210000-0000-4000-8000-000000000002'
  ),
  0::bigint,
  'seller cannot read another sellers conversation'
);

select is(
  (
    select count(*)
    from public.messages
    where conversation_id = 'f7210000-0000-4000-8000-000000000002'
  ),
  0::bigint,
  'seller cannot read another sellers messages'
);

select is(
  public.can_see_conversation('f7210000-0000-4000-8000-000000000001'),
  true,
  'seller can see a conversation for their contact'
);

select is(
  public.can_see_conversation('f7210000-0000-4000-8000-000000000002'),
  false,
  'can_see_conversation denies another sellers contact'
);

select is(
  (select count(*) from public.channels),
  0::bigint,
  'seller cannot read full channel rows'
);

select is(
  (select count(*) from public.channels_public),
  1::bigint,
  'seller can read the public channel status view'
);

select ok(
  not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'channels_public'
      and column_name = 'qr_code'
  ),
  'public channel view does not expose QR data'
);

select is(
  (select count(*) from public.quick_replies),
  1::bigint,
  'active sellers can read quick replies'
);

select throws_ok(
  $$select * from public.channel_auth_state$$,
  '42501',
  'permission denied for table channel_auth_state',
  'authenticated users cannot select channel auth state'
);

select throws_ok(
  $$
    insert into public.channel_commands (channel_id, command)
    values (
      (
        select id
        from public.channels_public
        where label = 'WhatsApp principal'
      ),
      'connect'
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "channel_commands"',
  'seller cannot insert channel commands'
);

select throws_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('seller-reply', 'Seller reply', 'Not allowed')
  $$,
  '42501',
  'new row violates row-level security policy for table "quick_replies"',
  'seller cannot write quick replies'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7200000-0000-4000-8000-000000000003',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (select count(*) from public.conversations),
  6::bigint,
  'manager can read every conversation'
);

select is(
  (select count(*) from public.messages),
  3::bigint,
  'manager can read every message'
);

select lives_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('horario', 'Horário', 'Nosso horário é...')
  $$,
  'manager can create quick replies'
);

select is(
  (select count(*) from public.quick_replies),
  2::bigint,
  'manager quick reply is visible'
);

select throws_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('not-valid!', 'Invalid', 'Invalid shortcut')
  $$,
  '23514',
  'new row for relation "quick_replies" violates check constraint "quick_replies_shortcut_format"',
  'quick reply shortcut rejects punctuation'
);

select lives_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('preço', 'Preço', 'Ação para amanhã é às 10h.')
  $$,
  'quick reply shortcut accepts preço'
);

select lives_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('promoção', 'Promoção', 'Ação para amanhã é às 10h.')
  $$,
  'quick reply shortcut accepts promoção'
);

select lives_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('café-1', 'Café', 'Ação para amanhã é às 10h.')
  $$,
  'quick reply shortcut accepts café-1'
);

select throws_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('Preço', 'Invalid case', 'Ação para amanhã é às 10h.')
  $$,
  '23514',
  'new row for relation "quick_replies" violates check constraint "quick_replies_shortcut_format"',
  'quick reply shortcut rejects uppercase'
);

select throws_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('pre ço', 'Invalid space', 'Ação para amanhã é às 10h.')
  $$,
  '23514',
  'new row for relation "quick_replies" violates check constraint "quick_replies_shortcut_format"',
  'quick reply shortcut rejects spaces'
);

select throws_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('preço!', 'Invalid punctuation', 'Ação para amanhã é às 10h.')
  $$,
  '23514',
  'new row for relation "quick_replies" violates check constraint "quick_replies_shortcut_format"',
  'quick reply shortcut rejects punctuation'
);

select throws_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values (U&'cafe\0301', 'Non-NFC', 'Ação para amanhã é às 10h.')
  $$,
  '23514',
  'new row for relation "quick_replies" violates check constraint "quick_replies_shortcut_format"',
  'quick reply shortcut rejects decomposed accent sequences'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7200000-0000-4000-8000-000000000004',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    insert into public.channel_commands (channel_id, command)
    values (
      (
        select id
        from public.channels_public
        where label = 'WhatsApp principal'
      ),
      'connect'
    )
  $$,
  'admin can insert a channel command'
);

select results_eq(
  $$
    select status::text, requested_by
    from public.channel_commands
  $$,
  $$
    values (
      'pending'::text,
      'f7200000-0000-4000-8000-000000000004'::uuid
    )
  $$,
  'channel command defaults to pending and records its requester'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7200000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    insert into public.messages (
      conversation_id,
      client_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      type,
      body
    )
    values (
      'f7210000-0000-4000-8000-000000000001',
      'f7230000-0000-4000-8000-000000000002',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000001',
      'queued',
      'text',
      'Queued seller message'
    )
  $$,
  'seller can insert a queued outbound message on their conversation'
);

select is(
  (
    select count(*)
    from public.messages
    where client_id = 'f7230000-0000-4000-8000-000000000002'
      and status = 'queued'
  ),
  1::bigint,
  'seller outbound message is queued'
);

select throws_ok(
  $$
    update public.conversations
    set unread_count = 5
    where id = 'f7210000-0000-4000-8000-000000000001'
  $$,
  '42501',
  'Authenticated users may only clear unread counts',
  'seller cannot set unread count to an arbitrary positive value'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      body
    )
    values (
      'f7210000-0000-4000-8000-000000000001',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000001',
      'sent',
      'Already sent'
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "messages"',
  'seller cannot insert an already-sent message'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      direction,
      sender_kind,
      status,
      body
    )
    values (
      'f7210000-0000-4000-8000-000000000001',
      'in',
      'contact',
      'received',
      'Forged inbound'
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "messages"',
  'seller cannot insert an inbound message'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      body
    )
    values (
      'f7210000-0000-4000-8000-000000000001',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000002',
      'queued',
      'Forged sender'
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "messages"',
  'seller cannot forge another sender'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      body
    )
    values (
      'f7210000-0000-4000-8000-000000000002',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000001',
      'queued',
      'Other sellers contact'
    )
  $$,
  '23503',
  'Conversation does not exist',
  'seller cannot insert on another sellers conversation'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      body
    )
    values (
      'f7210000-0000-4000-8000-000000000002',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000001',
      'queued',
      'Private conversation'
    )
  $$,
  '23503',
  'Conversation does not exist',
  'private conversations use the missing-conversation error'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      body
    )
    values (
      'f7250000-0000-4000-8000-000000000001',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000001',
      'queued',
      'Missing conversation'
    )
  $$,
  '23503',
  'Conversation does not exist',
  'random missing conversations use the same error'
);

select throws_ok(
  $$
    update public.messages
    set body = 'Tampered'
    where id = 'f7220000-0000-4000-8000-000000000001'
  $$,
  '42501',
  'permission denied for table messages',
  'seller cannot update messages'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      client_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      type,
      body
    )
    values (
      'f7210000-0000-4000-8000-000000000001',
      'f7230000-0000-4000-8000-000000000002',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000001',
      'queued',
      'text',
      'Duplicate client id'
    )
  $$,
  '23505',
  'duplicate key value violates unique constraint "messages_client_id_key"',
  'client id is unique'
);

select lives_ok(
  $$
    update public.conversations
    set unread_count = 0
    where id = 'f7210000-0000-4000-8000-000000000001'
  $$,
  'seller can update unread count'
);

select results_eq(
  $$
    select inbox::text, ai_paused, unread_count
    from public.conversations
    where id = 'f7210000-0000-4000-8000-000000000001'
  $$,
  $$ values ('sales'::text, true, 0) $$,
  'unread count is saved without changing inbox or AI pause'
);

select ok(
  not has_column_privilege(
    'authenticated',
    'public.conversations',
    'last_message_preview',
    'UPDATE'
  ),
  'seller cannot update the conversation preview column'
);

select ok(
  not has_column_privilege(
    'authenticated',
    'public.messages',
    'seq',
    'INSERT'
  ),
  'authenticated users cannot insert message sequence values'
);

select lives_ok(
  $$
    insert into public.conversations (channel_id, contact_id)
    values (
      (
        select id
        from public.channels_public
        where label = 'WhatsApp principal'
      ),
      'f7200000-0000-4000-8000-000000000107'
    )
  $$,
  'seller can create a conversation for a visible contact'
);

select is(
  (
    select count(*)
    from public.conversations
    where contact_id = 'f7200000-0000-4000-8000-000000000107'
  ),
  1::bigint,
  'visible contact conversation is created'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"role":"service_role"}',
  true
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  wa_timestamp
)
values (
  'f7220000-0000-4000-8000-000000000004',
  'f7210000-0000-4000-8000-000000000004',
  'in',
  'contact',
  'text',
  'Primeira mensagem',
  'received',
  pg_catalog.now() - interval '30 minutes'
);

select is(
  (
    select created_at
    from public.messages
    where id = 'f7220000-0000-4000-8000-000000000004'
  ),
  pg_catalog.now() - interval '30 minutes',
  'inbound message created_at follows its WhatsApp timestamp'
);

select results_eq(
  $$
    select
      last_message_at,
      last_message_preview,
      last_message_direction::text,
      unread_count
    from public.conversations
    where id = 'f7210000-0000-4000-8000-000000000004'
  $$,
  $$
    values (
      pg_catalog.now() - interval '30 minutes',
      'Primeira mensagem'::text,
      'in'::text,
      1
    )
  $$,
  'inbound message updates preview, timestamp, direction, and unread count'
);

select results_eq(
  $$
    select first_inbound_at, last_inbound_at, last_outbound_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000104'
  $$,
  $$
    values (
      pg_catalog.now() - interval '30 minutes',
      pg_catalog.now() - interval '30 minutes',
      null::timestamptz
    )
  $$,
  'inbound message updates contact inbound timestamps'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  wa_timestamp
)
values (
  'f7210000-0000-4000-8000-000000000004',
  'in',
  'contact',
  'text',
  'Mensagem antiga',
  'received',
  pg_catalog.now() - interval '31 minutes'
);

select is(
  (
    select first_inbound_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000104'
  ),
  pg_catalog.now() - interval '31 minutes',
  'older inbound inserted second moves first inbound timestamp earlier'
);

select results_eq(
  $$
    select
      last_message_at,
      last_message_preview,
      last_message_direction::text,
      unread_count
    from public.conversations
    where id = 'f7210000-0000-4000-8000-000000000004'
  $$,
  $$
    values (
      pg_catalog.now() - interval '30 minutes',
      'Primeira mensagem'::text,
      'in'::text,
      2
    )
  $$,
  'older inbound message does not overwrite the newer preview'
);

select set_config('app.message_import', 'on', true);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  type,
  status,
  wa_timestamp
)
values (
  'f7210000-0000-4000-8000-000000000004',
  'in',
  'contact',
  'image',
  'received',
  pg_catalog.now() - interval '29 minutes'
);

select set_config('app.message_import', 'off', true);

select results_eq(
  $$
    select last_message_at, last_message_preview, unread_count
    from public.conversations
    where id = 'f7210000-0000-4000-8000-000000000004'
  $$,
  $$
    values (
      pg_catalog.now() - interval '29 minutes',
      '📷 Foto'::text,
      2
    )
  $$,
  'history import updates preview without incrementing unread count'
);

select is(
  (
    select count(*)
    from public.activities
    where contact_id = 'f7200000-0000-4000-8000-000000000104'
      and type = 'field_changed'
  ),
  0::bigint,
  'message timestamp updates do not create field changed activities'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  wa_timestamp
)
values
  (
    'f7210000-0000-4000-8000-000000000005',
    'in',
    'contact',
    'text',
    'AI contact inbound',
    'received',
    pg_catalog.now() - interval '10 minutes'
  ),
  (
    'f7210000-0000-4000-8000-000000000006',
    'in',
    'contact',
    'text',
    'User contact inbound',
    'received',
    pg_catalog.now() - interval '5 minutes'
  );

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  wa_timestamp
)
values (
  'f7210000-0000-4000-8000-000000000005',
  'out',
  'automation',
  'text',
  'Automated follow-up',
  'sent',
  pg_catalog.now() - interval '9 minutes'
);

select is(
  (
    select first_response_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000105'
  ),
  null::timestamptz,
  'automation does not set first response'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  wa_timestamp
)
values (
  'f7210000-0000-4000-8000-000000000005',
  'out',
  'ai',
  'text',
  'AI reply before inbound',
  'sent',
  pg_catalog.now() - interval '11 minutes'
);

select is(
  (
    select first_response_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000105'
  ),
  null::timestamptz,
  'response timestamp before inbound is ignored'
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  wa_timestamp
)
values (
  'f7260000-0000-4000-8000-000000000001',
  'f7210000-0000-4000-8000-000000000005',
  'out',
  'ai',
  'text',
  'AI queued response',
  'queued',
  pg_catalog.now() - interval '8 minutes'
);

select is(
  (
    select first_response_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000105'
  ),
  null::timestamptz,
  'queued AI reply does not set the first response timestamp'
);

update public.messages
set status = 'sent'
where id = 'f7260000-0000-4000-8000-000000000001';

select is(
  (
    select first_response_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000105'
  ),
  pg_catalog.now() - interval '8 minutes',
  'accepted AI reply sets the first response timestamp'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status,
  wa_timestamp
)
values (
  'f7210000-0000-4000-8000-000000000005',
  'out',
  'user',
  'f7200000-0000-4000-8000-000000000001',
  'text',
  'Later user response',
  'sent',
  pg_catalog.now() - interval '7 minutes'
);

select is(
  (
    select first_response_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000105'
  ),
  pg_catalog.now() - interval '8 minutes',
  'later response does not overwrite first response'
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  wa_timestamp
)
values (
  'f7260000-0000-4000-8000-000000000002',
  'f7210000-0000-4000-8000-000000000006',
  'out',
  'user',
  'text',
  'User reply',
  'queued',
  pg_catalog.now() - interval '4 minutes'
);

update public.messages
set status = 'failed'
where id = 'f7260000-0000-4000-8000-000000000002';

select is(
  (
    select first_response_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000106'
  ),
  null::timestamptz,
  'queued then failed reply does not set the first response timestamp'
);

update public.messages
set status = 'sent'
where id = 'f7260000-0000-4000-8000-000000000002';

select is(
  (
    select first_response_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000106'
  ),
  pg_catalog.now() - interval '4 minutes',
  'successful retry sets the first response timestamp'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  wa_timestamp
)
values (
  'f7210000-0000-4000-8000-000000000006',
  'out',
  'ai',
  'text',
  'Later AI response',
  'sent',
  pg_catalog.now() - interval '3 minutes'
);

select is(
  (
    select first_response_at
    from public.contacts
    where id = 'f7200000-0000-4000-8000-000000000106'
  ),
  pg_catalog.now() - interval '4 minutes',
  'later AI reply does not overwrite a user first response'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      channel_id,
      direction,
      sender_kind,
      status,
      body
    )
    values (
      'f7210000-0000-4000-8000-000000000004',
      'f7240000-0000-4000-8000-000000000001',
      'in',
      'contact',
      'received',
      'Wrong channel'
    )
  $$,
  '23514',
  'Message channel must match conversation channel',
  'message channel must match its conversation'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  provider_message_id
)
values (
  'f7210000-0000-4000-8000-000000000004',
  'in',
  'contact',
  'text',
  'Provider id first use',
  'received',
  'provider-duplicate-test'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      direction,
      sender_kind,
      type,
      body,
      status,
      provider_message_id
    )
    values (
      'f7210000-0000-4000-8000-000000000004',
      'in',
      'contact',
      'text',
      'Provider id duplicate',
      'received',
      'provider-duplicate-test'
    )
  $$,
  '23505',
  'duplicate key value violates unique constraint "messages_channel_provider_message_unique"',
  'provider message id is unique within a channel'
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status,
  wa_timestamp
)
values (
  'f7220000-0000-4000-8000-000000000005',
  'f7210000-0000-4000-8000-000000000004',
  'out',
  'user',
  'f7200000-0000-4000-8000-000000000001',
  'text',
  'Outbound user message',
  'queued',
  pg_catalog.now() - interval '1 day'
);

select is(
  (
    select created_at
    from public.messages
    where id = 'f7220000-0000-4000-8000-000000000005'
  ),
  pg_catalog.now(),
  'outbound user message keeps the database insert timestamp'
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  provider_message_id,
  wa_timestamp
)
values
  (
    'f7220000-0000-4000-8000-000000000006',
    'f7210000-0000-4000-8000-000000000004',
    'in',
    'contact',
    'text',
    'Same-second first',
    'received',
    'same-second-first',
    '2001-01-01T00:00:00Z'
  ),
  (
    'f7220000-0000-4000-8000-000000000007',
    'f7210000-0000-4000-8000-000000000004',
    'in',
    'contact',
    'text',
    'Same-second second',
    'received',
    'same-second-second',
    '2001-01-01T00:00:00Z'
  );

select results_eq(
  $$
    select body
    from public.messages
    where id in (
      'f7220000-0000-4000-8000-000000000006',
      'f7220000-0000-4000-8000-000000000007'
    )
    order by seq
  $$,
  $$
    values
      ('Same-second first'::text),
      ('Same-second second'::text)
  $$,
  'same-second inbound messages retain insertion order by sequence'
);

select ok(
  has_column_privilege(
    'authenticated',
    'public.messages',
    'media_status',
    'INSERT'
  ),
  'authenticated users can set outbound media status'
);

select ok(
  has_column_privilege(
    'authenticated',
    'public.messages',
    'source_media_id',
    'INSERT'
  ),
  'authenticated users can insert source media references'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7200000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    insert into public.messages (
      conversation_id,
      client_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      type,
      caption,
      media_path,
      media_mime,
      media_size,
      media_status
    )
    values (
      'f7210000-0000-4000-8000-000000000001',
      'f7230000-0000-4000-8000-000000000003',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000001',
      'queued',
      'image',
      'Own media',
      'f7210000-0000-4000-8000-000000000001/own.jpg',
      'image/jpeg',
      1024,
      'ready'
    )
  $$,
  'seller can insert media in their conversation folder'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      client_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      type,
      media_path,
      media_mime,
      media_size,
      media_status
    )
    values (
      'f7210000-0000-4000-8000-000000000001',
      'f7230000-0000-4000-8000-000000000004',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000001',
      'queued',
      'image',
      'f7210000-0000-4000-8000-000000000002/other.jpg',
      'image/jpeg',
      1024,
      'ready'
    )
  $$,
  '42501',
  'Authenticated media paths must belong to their conversation',
  'seller cannot point a message to another conversation media folder'
);

select throws_ok(
  $$
    insert into public.messages (
      conversation_id,
      client_id,
      direction,
      sender_kind,
      sender_user_id,
      status,
      source_media_id
    )
    values (
      'f7210000-0000-4000-8000-000000000001',
      'f7230000-0000-4000-8000-000000000005',
      'out',
      'user',
      'f7200000-0000-4000-8000-000000000001',
      'queued',
      'f7260000-0000-4000-8000-000000000001'
    )
  $$,
  '23503',
  'Source media does not exist',
  'seller cannot reference unknown source media'
);

reset role;

set local role anon;

select ok(
  not has_table_privilege('anon', 'public.messages', 'SELECT'),
  'anonymous users cannot read messages'
);

select ok(
  not has_table_privilege('anon', 'public.conversations', 'SELECT'),
  'anonymous users cannot read conversations'
);

select ok(
  not has_table_privilege('anon', 'public.channels_public', 'SELECT'),
  'anonymous users cannot read channel status'
);

select * from finish();
rollback;
