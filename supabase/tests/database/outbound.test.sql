begin;

select plan(41);

insert into public.channels (id, provider, label)
values (
  'f7300000-0000-4000-8000-000000000001',
  'baileys',
  'Outbound test'
);

insert into public.contacts (id, name, assignee_kind)
values
  ('f7310000-0000-4000-8000-000000000001', 'Outbound one', 'none'),
  ('f7310000-0000-4000-8000-000000000002', 'Outbound two', 'none'),
  ('f7310000-0000-4000-8000-000000000003', 'Outbound three', 'none'),
  ('f7310000-0000-4000-8000-000000000004', 'Outbound four', 'none'),
  ('f7310000-0000-4000-8000-000000000005', 'Outbound five', 'none');

insert into public.conversations (id, channel_id, contact_id)
values
  (
    'f7320000-0000-4000-8000-000000000001',
    'f7300000-0000-4000-8000-000000000001',
    'f7310000-0000-4000-8000-000000000001'
  ),
  (
    'f7320000-0000-4000-8000-000000000002',
    'f7300000-0000-4000-8000-000000000001',
    'f7310000-0000-4000-8000-000000000002'
  ),
  (
    'f7320000-0000-4000-8000-000000000003',
    'f7300000-0000-4000-8000-000000000001',
    'f7310000-0000-4000-8000-000000000003'
  ),
  (
    'f7320000-0000-4000-8000-000000000004',
    'f7300000-0000-4000-8000-000000000001',
    'f7310000-0000-4000-8000-000000000004'
  ),
  (
    'f7320000-0000-4000-8000-000000000005',
    'f7300000-0000-4000-8000-000000000001',
    'f7310000-0000-4000-8000-000000000005'
  );

insert into public.messages (
  id,
  conversation_id,
  channel_id,
  direction,
  sender_kind,
  type,
  body,
  status,
  attempts,
  provider_message_id
)
values
  (
    'f7300000-0000-4000-8000-000000000201',
    'f7320000-0000-4000-8000-000000000001',
    'f7300000-0000-4000-8000-000000000001',
    'out',
    'user',
    'text',
    'first',
    'queued',
    0,
    null
  ),
  (
    'f7300000-0000-4000-8000-000000000200',
    'f7320000-0000-4000-8000-000000000001',
    'f7300000-0000-4000-8000-000000000001',
    'out',
    'user',
    'text',
    'second',
    'queued',
    0,
    null
  ),
  (
    'f7300000-0000-4000-8000-000000000203',
    'f7320000-0000-4000-8000-000000000002',
    'f7300000-0000-4000-8000-000000000001',
    'out',
    'user',
    'text',
    'stale',
    'sending',
    3,
    'provider-stale'
  ),
  (
    'f7300000-0000-4000-8000-000000000204',
    'f7320000-0000-4000-8000-000000000003',
    'f7300000-0000-4000-8000-000000000001',
    'out',
    'user',
    'text',
    'recent',
    'sending',
    1,
    'provider-recent'
  ),
  (
    'f7300000-0000-4000-8000-000000000205',
    'f7320000-0000-4000-8000-000000000004',
    'f7300000-0000-4000-8000-000000000001',
    'out',
    'user',
    'text',
    'complete',
    'sending',
    1,
    'provider-complete'
  ),
  (
    'f7300000-0000-4000-8000-000000000206',
    'f7320000-0000-4000-8000-000000000004',
    'f7300000-0000-4000-8000-000000000001',
    'out',
    'user',
    'text',
    'delivered',
    'delivered',
    1,
    'provider-delivered'
  ),
  (
    'f7300000-0000-4000-8000-000000000207',
    'f7320000-0000-4000-8000-000000000004',
    'f7300000-0000-4000-8000-000000000001',
    'out',
    'user',
    'text',
    'read',
    'read',
    1,
    'provider-read'
  ),
  (
    'f7300000-0000-4000-8000-000000000208',
    'f7320000-0000-4000-8000-000000000005',
    'f7300000-0000-4000-8000-000000000001',
    'out',
    'user',
    'text',
    'retry',
    'sending',
    2,
    'provider-retry'
  ),
  (
    'f7300000-0000-4000-8000-000000000209',
    'f7320000-0000-4000-8000-000000000005',
    'f7300000-0000-4000-8000-000000000001',
    'out',
    'user',
    'text',
    'final failure',
    'sending',
    5,
    'provider-final'
  );

select ok(
  to_regprocedure('public.claim_outbound_messages(uuid,integer)') is not null,
  'claim_outbound_messages exists'
);
select ok(
  to_regprocedure('public.requeue_stale_sending(uuid,interval)') is not null,
  'requeue_stale_sending exists'
);
select ok(
  to_regprocedure('public.complete_outbound(uuid)') is not null,
  'complete_outbound exists'
);
select ok(
  to_regprocedure('public.fail_outbound(uuid,text,timestamp with time zone)')
    is not null,
  'fail_outbound exists'
);
select ok(
  to_regprocedure('public.fail_outbound_ack(uuid,text)') is not null,
  'fail_outbound_ack exists'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.claim_outbound_messages(uuid,integer)',
    'execute'
  ),
  'authenticated cannot claim outbound messages'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.requeue_stale_sending(uuid,interval)',
    'execute'
  ),
  'authenticated cannot requeue stale sends'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.complete_outbound(uuid)',
    'execute'
  ),
  'authenticated cannot complete outbound messages'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.fail_outbound(uuid,text,timestamp with time zone)',
    'execute'
  ),
  'authenticated cannot fail outbound messages'
);
select ok(
  not has_function_privilege(
    'authenticated',
    'public.fail_outbound_ack(uuid,text)',
    'execute'
  ),
  'authenticated cannot fail outbound acknowledgements'
);

select ok(
  has_function_privilege(
    'service_role',
    'public.claim_outbound_messages(uuid,integer)',
    'execute'
  ),
  'service role can claim outbound messages'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.requeue_stale_sending(uuid,interval)',
    'execute'
  ),
  'service role can requeue stale sends'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.complete_outbound(uuid)',
    'execute'
  ),
  'service role can complete outbound messages'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.fail_outbound(uuid,text,timestamp with time zone)',
    'execute'
  ),
  'service role can fail outbound messages'
);
select ok(
  has_function_privilege(
    'service_role',
    'public.fail_outbound_ack(uuid,text)',
    'execute'
  ),
  'service role can fail outbound acknowledgements'
);

select is(
  (
    select id
    from public.claim_outbound_messages(
      'f7300000-0000-4000-8000-000000000001',
      10
    )
  ),
  'f7300000-0000-4000-8000-000000000201'::uuid,
  'claim selects the oldest queued message in a conversation'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000201'
  ),
  'sending',
  'claim changes the message status to sending'
);
select is(
  (
    select attempts
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000201'
  ),
  1,
  'claim increments the attempt count'
);
select is(
  (
    select provider_message_id
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000201'
  ),
  '3EB0AC136E1FED8A3D1363F3',
  'claim assigns the deterministic provider id'
);
select is(
  (
    select count(*)::integer
    from public.claim_outbound_messages(
      'f7300000-0000-4000-8000-000000000001',
      10
    )
  ),
  0,
  'claim holds later messages until the earlier send completes'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000200'
  ),
  'queued',
  'later conversation message remains queued'
);

alter table public.messages disable trigger messages_set_updated_at;
update public.messages
set updated_at = pg_catalog.now() - interval '3 minutes'
where id = 'f7300000-0000-4000-8000-000000000203';
alter table public.messages enable trigger messages_set_updated_at;

select is(
  public.requeue_stale_sending(
    'f7300000-0000-4000-8000-000000000001',
    interval '2 minutes'
  ),
  1,
  'requeue_stale_sending only requeues stale rows'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000203'
  ),
  'queued',
  'stale sending message is queued again'
);
select is(
  (
    select provider_message_id
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000203'
  ),
  'provider-stale',
  'stale requeue preserves the deterministic provider id'
);
select is(
  (
    select attempts
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000203'
  ),
  3,
  'stale requeue does not consume an additional attempt'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000204'
  ),
  'sending',
  'recent sending message is not requeued'
);

select public.complete_outbound('f7300000-0000-4000-8000-000000000205');
select public.complete_outbound('f7300000-0000-4000-8000-000000000206');
select public.complete_outbound('f7300000-0000-4000-8000-000000000207');

select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000205'
  ),
  'sent',
  'complete_outbound marks sending messages sent'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000206'
  ),
  'delivered',
  'complete_outbound does not downgrade delivered receipts'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000207'
  ),
  'read',
  'complete_outbound does not downgrade read receipts'
);

select public.fail_outbound_ack(
  'f7300000-0000-4000-8000-000000000001',
  'provider-complete'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000205'
  ),
  'failed',
  'error acknowledgement fails a sent outbound message'
);
select is(
  (
    select error
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000205'
  ),
  'provider_rejected',
  'error acknowledgement stores a generic provider rejection'
);
select public.fail_outbound_ack(
  'f7300000-0000-4000-8000-000000000001',
  'provider-delivered'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000206'
  ),
  'delivered',
  'error acknowledgement does not downgrade delivered messages'
);
select is(
  (
    select error
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000206'
  ),
  null,
  'error acknowledgement leaves delivered message errors unchanged'
);
select public.fail_outbound_ack(
  'f7300000-0000-4000-8000-000000000001',
  'provider-read'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000207'
  ),
  'read',
  'error acknowledgement does not downgrade read messages'
);
select is(
  (
    select error
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000207'
  ),
  null,
  'error acknowledgement leaves read message errors unchanged'
);

select public.fail_outbound(
  'f7300000-0000-4000-8000-000000000208',
  'temporary send error',
  pg_catalog.now() + interval '30 seconds'
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000208'
  ),
  'queued',
  'fail_outbound requeues retryable sends'
);
select ok(
  (
    select next_attempt_at > pg_catalog.now()
      and next_attempt_at <= pg_catalog.now() + interval '30 seconds'
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000208'
  ),
  'retry time is stored on the message'
);
select is(
  (
    select error
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000208'
  ),
  'temporary send error',
  'retryable error is retained'
);

select public.fail_outbound(
  'f7300000-0000-4000-8000-000000000209',
  'permanent send error',
  null
);
select is(
  (
    select status::text
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000209'
  ),
  'failed',
  'fail_outbound marks exhausted sends failed'
);
select is(
  (
    select error
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000209'
  ),
  'permanent send error',
  'final error is retained'
);
select is(
  (
    select next_attempt_at
    from public.messages
    where id = 'f7300000-0000-4000-8000-000000000209'
  ),
  null::timestamptz,
  'final failure clears the retry time'
);

select * from finish();

rollback;
