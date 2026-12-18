begin;

select plan(18);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7300000-0000-4000-8000-000000000001',
    'conversation-retry-owner@example.test',
    '{"role":"seller"}',
    '{"full_name":"Conversation Retry Owner"}'
  ),
  (
    'f7300000-0000-4000-8000-000000000002',
    'conversation-retry-other@example.test',
    '{"role":"seller"}',
    '{"full_name":"Conversation Retry Other"}'
  );

insert into public.contacts (id, name, assignee_kind, assignee_user_id)
values
  (
    'f7300000-0000-4000-8000-000000000101',
    'Conversation Retry Owner Contact',
    'user',
    'f7300000-0000-4000-8000-000000000001'
  ),
  (
    'f7300000-0000-4000-8000-000000000102',
    'Conversation Retry Other Contact',
    'user',
    'f7300000-0000-4000-8000-000000000002'
  );

insert into public.conversations (id, channel_id, contact_id)
select conversation.id, channel.id, conversation.contact_id
from (
  values
    (
      'f7310000-0000-4000-8000-000000000001'::uuid,
      'f7300000-0000-4000-8000-000000000101'::uuid
    ),
    (
      'f7310000-0000-4000-8000-000000000002'::uuid,
      'f7300000-0000-4000-8000-000000000102'::uuid
    )
) as conversation(id, contact_id)
cross join lateral (
  select id
  from public.channels
  where label = 'WhatsApp principal'
) as channel;

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status,
  attempts,
  error
)
values
  (
    'f7320000-0000-4000-8000-000000000001',
    'f7310000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7300000-0000-4000-8000-000000000001',
    'text',
    'Failed seller message',
    'failed',
    4,
    'Temporary send error'
  ),
  (
    'f7320000-0000-4000-8000-000000000002',
    'f7310000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7300000-0000-4000-8000-000000000001',
    'text',
    'Already sent message',
    'sent',
    1,
    null
  ),
  (
    'f7320000-0000-4000-8000-000000000003',
    'f7310000-0000-4000-8000-000000000001',
    'in',
    'contact',
    null,
    'text',
    'Inbound message',
    'received',
    0,
    null
  ),
  (
    'f7320000-0000-4000-8000-000000000004',
    'f7310000-0000-4000-8000-000000000001',
    'out',
    'ai',
    null,
    'text',
    'Failed AI message',
    'failed',
    2,
    'Temporary AI send error'
  ),
  (
    'f7320000-0000-4000-8000-000000000005',
    'f7310000-0000-4000-8000-000000000002',
    'out',
    'user',
    'f7300000-0000-4000-8000-000000000002',
    'text',
    'Private seller message',
    'failed',
    3,
    'Temporary send error'
  );

select has_column(
  'public',
  'conversations',
  'contact_typing_at',
  'conversations has a contact typing timestamp'
);

select ok(
  not has_column_privilege(
    'authenticated',
    'public.conversations',
    'contact_typing_at',
    'UPDATE'
  ),
  'authenticated cannot update the contact typing timestamp'
);

select ok(
  to_regprocedure('public.retry_outbound_message(uuid)') is not null,
  'retry_outbound_message exists'
);

select is(
  (
    select procedure.prosecdef
    from pg_catalog.pg_proc as procedure
    where procedure.oid =
      'public.retry_outbound_message(uuid)'::pg_catalog.regprocedure
  ),
  true,
  'retry_outbound_message runs as a security definer'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.retry_outbound_message(uuid)',
    'EXECUTE'
  ),
  'authenticated can execute retry_outbound_message'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.retry_outbound_message(uuid)',
    'EXECUTE'
  ),
  'anonymous users cannot execute retry_outbound_message'
);

select ok(
  exists (
    select 1
    from pg_catalog.pg_trigger as trigger
    join pg_catalog.pg_proc as procedure
      on procedure.oid = trigger.tgfoid
    where trigger.tgrelid = 'public.messages'::pg_catalog.regclass
      and trigger.tgname = 'messages_notify_queued'
      and not trigger.tgisinternal
      and procedure.proname = 'notify_queued_message'
      and pg_catalog.pg_get_triggerdef(trigger.oid) ilike '%queued%'
      and pg_catalog.pg_get_functiondef(procedure.oid) ilike '%pg_notify%'
  ),
  'queued message updates invoke the outbound notification trigger'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7300000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$select public.retry_outbound_message('f7320000-0000-4000-8000-000000000001')$$,
  'a seller can retry a failed user message in a visible conversation'
);

select is(
  (
    select status::text
    from public.messages
    where id = 'f7320000-0000-4000-8000-000000000001'
  ),
  'queued',
  'retry changes the failed message to queued'
);

select is(
  (
    select attempts
    from public.messages
    where id = 'f7320000-0000-4000-8000-000000000001'
  ),
  0,
  'retry resets message attempts'
);

select is(
  (
    select error
    from public.messages
    where id = 'f7320000-0000-4000-8000-000000000001'
  ),
  null,
  'retry clears the previous error'
);

select ok(
  (
    select next_attempt_at is not null
    from public.messages
    where id = 'f7320000-0000-4000-8000-000000000001'
  ),
  'retry schedules the message immediately'
);

select throws_ok(
  $$select public.retry_outbound_message('f7320000-0000-4000-8000-000000000002')$$,
  '42501',
  'Not authorized to retry this message',
  'a non-failed message cannot be retried'
);

select throws_ok(
  $$select public.retry_outbound_message('f7320000-0000-4000-8000-000000000003')$$,
  '42501',
  'Not authorized to retry this message',
  'an inbound message cannot be retried'
);

select throws_ok(
  $$select public.retry_outbound_message('f7320000-0000-4000-8000-000000000004')$$,
  '42501',
  'Not authorized to retry this message',
  'an AI message cannot be retried by a seller'
);

select throws_ok(
  $$select public.retry_outbound_message('f7320000-0000-4000-8000-000000000005')$$,
  '42501',
  'Not authorized to retry this message',
  'a seller cannot retry a message in a conversation they cannot see'
);

select throws_ok(
  $$
    update public.conversations
    set contact_typing_at = pg_catalog.now()
    where id = 'f7310000-0000-4000-8000-000000000001'
  $$,
  '42501',
  'permission denied for table conversations',
  'authenticated cannot write contact_typing_at'
);

select is(
  (
    select contact_typing_at
    from public.conversations
    where id = 'f7310000-0000-4000-8000-000000000001'
  ),
  null,
  'the denied typing update leaves the timestamp unchanged'
);

select * from finish();
rollback;
