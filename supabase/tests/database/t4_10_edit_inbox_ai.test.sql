begin;

select plan(69);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7700000-0000-4000-8000-000000000001',
    't410-seller-a@example.test',
    '{"role":"seller"}',
    '{"full_name":"Ana Silva"}'
  ),
  (
    'f7700000-0000-4000-8000-000000000002',
    't410-seller-b@example.test',
    '{"role":"seller"}',
    '{"full_name":"Bia Souza"}'
  ),
  (
    'f7700000-0000-4000-8000-000000000003',
    't410-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Marta Lima"}'
  );

insert into public.contacts (
  id,
  name,
  phone_e164,
  assignee_kind,
  assignee_user_id
)
values
  (
    'f7700000-0000-4000-8000-000000000101',
    'Edit Contact',
    '+5511990007101',
    'user',
    'f7700000-0000-4000-8000-000000000001'
  ),
  (
    'f7700000-0000-4000-8000-000000000102',
    'Invisible Contact',
    '+5511990007102',
    'user',
    'f7700000-0000-4000-8000-000000000002'
  ),
  (
    'f7700000-0000-4000-8000-000000000103',
    'Pause Contact',
    '+5511990007103',
    'user',
    'f7700000-0000-4000-8000-000000000001'
  ),
  (
    'f7700000-0000-4000-8000-000000000104',
    'Takeover Contact',
    '+5511990007104',
    'user',
    'f7700000-0000-4000-8000-000000000001'
  ),
  (
    'f7700000-0000-4000-8000-000000000105',
    'AI Contact',
    '+5511990007105',
    'user',
    'f7700000-0000-4000-8000-000000000001'
  ),
  (
    'f7700000-0000-4000-8000-000000000106',
    'Automation Contact',
    '+5511990007106',
    'user',
    'f7700000-0000-4000-8000-000000000001'
  ),
  (
    'f7700000-0000-4000-8000-000000000107',
    'Inbox Contact',
    '+5511990007107',
    'user',
    'f7700000-0000-4000-8000-000000000001'
  ),
  (
    'f7700000-0000-4000-8000-000000000108',
    'Phone takeover Contact',
    '+5511990007108',
    'user',
    'f7700000-0000-4000-8000-000000000001'
  ),
  (
    'f7700000-0000-4000-8000-000000000109',
    'Echo takeover Contact',
    '+5511990007109',
    'user',
    'f7700000-0000-4000-8000-000000000001'
  ),
  (
    'f7700000-0000-4000-8000-000000000110',
    'Edit Preview Contact',
    '+5511990007110',
    'user',
    'f7700000-0000-4000-8000-000000000001'
  );

update public.contacts
set
  wa_jid = case id
    when 'f7700000-0000-4000-8000-000000000108'
      then '5511990007108@s.whatsapp.net'
    when 'f7700000-0000-4000-8000-000000000109'
      then '5511990007109@s.whatsapp.net'
  end
where id in (
  'f7700000-0000-4000-8000-000000000108',
  'f7700000-0000-4000-8000-000000000109'
);

insert into public.conversations (id, channel_id, contact_id, ai_paused)
select conversation.id, channel.id, conversation.contact_id, conversation.ai_paused
from (
  values
    (
      'f7710000-0000-4000-8000-000000000001'::uuid,
      'f7700000-0000-4000-8000-000000000101'::uuid,
      true
    ),
    (
      'f7710000-0000-4000-8000-000000000002'::uuid,
      'f7700000-0000-4000-8000-000000000102'::uuid,
      false
    ),
    (
      'f7710000-0000-4000-8000-000000000003'::uuid,
      'f7700000-0000-4000-8000-000000000103'::uuid,
      false
    ),
    (
      'f7710000-0000-4000-8000-000000000004'::uuid,
      'f7700000-0000-4000-8000-000000000104'::uuid,
      false
    ),
    (
      'f7710000-0000-4000-8000-000000000005'::uuid,
      'f7700000-0000-4000-8000-000000000105'::uuid,
      false
    ),
    (
      'f7710000-0000-4000-8000-000000000006'::uuid,
      'f7700000-0000-4000-8000-000000000106'::uuid,
      false
    ),
    (
      'f7710000-0000-4000-8000-000000000007'::uuid,
      'f7700000-0000-4000-8000-000000000107'::uuid,
      false
    ),
    (
      'f7710000-0000-4000-8000-000000000008'::uuid,
      'f7700000-0000-4000-8000-000000000108'::uuid,
      false
    ),
    (
      'f7710000-0000-4000-8000-000000000009'::uuid,
      'f7700000-0000-4000-8000-000000000109'::uuid,
      false
    ),
    (
      'f7710000-0000-4000-8000-000000000010'::uuid,
      'f7700000-0000-4000-8000-000000000110'::uuid,
      true
    )
) as conversation(id, contact_id, ai_paused)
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
  provider_message_id,
  status,
  created_at
)
values
  (
    'f7720000-0000-4000-8000-000000000001',
    'f7710000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'Original body',
    'provider-edit-success',
    'sent',
    pg_catalog.now()
  ),
  (
    'f7720000-0000-4000-8000-000000000002',
    'f7710000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'Expired body',
    'provider-edit-expired',
    'sent',
    pg_catalog.now() - interval '16 minutes'
  ),
  (
    'f7720000-0000-4000-8000-000000000003',
    'f7710000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'image',
    null,
    'provider-edit-image',
    'sent',
    pg_catalog.now()
  ),
  (
    'f7720000-0000-4000-8000-000000000004',
    'f7710000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'Failed body',
    'provider-edit-failed',
    'failed',
    pg_catalog.now()
  ),
  (
    'f7720000-0000-4000-8000-000000000005',
    'f7710000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'Queued body',
    'provider-edit-queued',
    'queued',
    pg_catalog.now()
  ),
  (
    'f7720000-0000-4000-8000-000000000006',
    'f7710000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'Unchanged body',
    'provider-edit-unchanged',
    'delivered',
    pg_catalog.now()
  ),
  (
    'f7720000-0000-4000-8000-000000000007',
    'f7710000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'Missing provider id',
    null,
    'sent',
    pg_catalog.now()
  ),
  (
    'f7720000-0000-4000-8000-000000000008',
    'f7710000-0000-4000-8000-000000000001',
    'in',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'Inbound body',
    'provider-edit-inbound',
    'received',
    pg_catalog.now()
  ),
  (
    'f7720000-0000-4000-8000-000000000009',
    'f7710000-0000-4000-8000-000000000001',
    'out',
    'system',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'System body',
    'provider-edit-system',
    'sent',
    pg_catalog.now()
  ),
  (
    'f7720000-0000-4000-8000-000000000011',
    'f7710000-0000-4000-8000-000000000010',
    'out',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'Older outbound body',
    'provider-preview-older',
    'sent',
    pg_catalog.now() - interval '2 minutes'
  ),
  (
    'f7720000-0000-4000-8000-000000000012',
    'f7710000-0000-4000-8000-000000000010',
    'out',
    'user',
    'f7700000-0000-4000-8000-000000000001',
    'text',
    'Latest outbound body',
    'provider-preview-latest',
    'sent',
    pg_catalog.now() - interval '1 minute'
  );

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  provider_message_id,
  status,
  error
)
values (
  'f7720000-0000-4000-8000-000000000010',
  'f7710000-0000-4000-8000-000000000001',
  'out',
  'user',
  'f7700000-0000-4000-8000-000000000001',
  'text',
  'Previously failed edit',
  'provider-edit-retry',
  'sent',
  'edit_failed'
);

update public.conversations
set
  last_message_at = '2026-12-13T00:00:00Z'::timestamptz,
  last_message_preview = 'before notice',
  last_message_direction = 'in',
  unread_count = 4
where id = 'f7710000-0000-4000-8000-000000000003';

update public.contacts
set
  first_response_at = '2026-12-12T20:00:00Z'::timestamptz,
  last_outbound_at = '2026-12-12T21:00:00Z'::timestamptz
where id = 'f7700000-0000-4000-8000-000000000103';

select ok(
  to_regprocedure(
    'public.edit_outbound_message(uuid,text)'
  ) is not null,
  'outbound edit RPC exists'
);

select ok(
  (
    select procedure.prosecdef
    from pg_catalog.pg_proc as procedure
    where procedure.oid =
      'public.edit_outbound_message(uuid,text)'::pg_catalog.regprocedure
  ),
  'outbound edit RPC is security definer'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.edit_outbound_message(uuid,text)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'anon',
    'public.edit_outbound_message(uuid,text)',
    'EXECUTE'
  ),
  'only authenticated users can execute the outbound edit RPC'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000001',
      '  Updated body  '
    )
  $$,
  'the author can edit a sent text message within 15 minutes'
);

reset role;

select is(
  (
    select body
    from public.messages
    where id = 'f7720000-0000-4000-8000-000000000001'
  ),
  'Updated body',
  'the RPC trims the new body'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000010',
      'Retried edit'
    )
  $$,
  'a sent edit-failed message can be edited again'
);

reset role;

select is(
  (
    select error
    from public.messages
    where id = 'f7720000-0000-4000-8000-000000000010'
  ),
  null,
  'a successful edit retry clears edit_failed'
);

select is(
  (
    select edited_body_history -> 0 ->> 'body'
    from public.messages
    where id = 'f7720000-0000-4000-8000-000000000001'
  ),
  'Original body',
  'the edit appends the old body to history'
);

select is(
  (
    select edited_body_history -> 0 -> 'caption'
    from public.messages
    where id = 'f7720000-0000-4000-8000-000000000001'
  ),
  'null'::jsonb,
  'outbound edit history keeps the previous caption value'
);

select is(
  (
    select edited_body_history -> 0 ->> 'new_body'
    from public.messages
    where id = 'f7720000-0000-4000-8000-000000000001'
  ),
  'Updated body',
  'outbound edit history records the new body'
);

select is(
  (
    select edited_body_history -> 0 ->> 'source'
    from public.messages
    where id = 'f7720000-0000-4000-8000-000000000001'
  ),
  'crm',
  'outbound edit history identifies CRM edits'
);

select is(
  (
    select count(*)::integer
    from public.jobs
    where type = 'message.edit'
      and payload = '{"message_id":"f7720000-0000-4000-8000-000000000001","body":"Updated body"}'
  ),
  1,
  'the edit enqueues one message.edit job'
);

select ok(
  (
    select idempotency_key like 'message.edit:f7720000-0000-4000-8000-000000000001:%'
    from public.jobs
    where type = 'message.edit'
      and payload = '{"message_id":"f7720000-0000-4000-8000-000000000001","body":"Updated body"}'
  ),
  'the edit job uses the message and edit time as its idempotency key'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000011',
      'Edited older outbound'
    )
  $$,
  'editing an older outbound message succeeds'
);

reset role;

select results_eq(
  $$
    select last_message_at, last_message_preview, unread_count
    from public.conversations
    where id = 'f7710000-0000-4000-8000-000000000010'
  $$,
  $$
    select created_at, 'Latest outbound body'::text, 0
    from public.messages
    where id = 'f7720000-0000-4000-8000-000000000012'
  $$,
  'editing an older message leaves the latest preview, time, and unread count alone'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000012',
      'Edited latest outbound'
    )
  $$,
  'editing the latest outbound message succeeds'
);

reset role;

select results_eq(
  $$
    select last_message_at, last_message_preview, unread_count
    from public.conversations
    where id = 'f7710000-0000-4000-8000-000000000010'
  $$,
  $$
    select created_at, 'Edited latest outbound'::text, 0
    from public.messages
    where id = 'f7720000-0000-4000-8000-000000000012'
  $$,
  'editing the latest outbound message refreshes only its preview'
);

select set_config(
  'request.jwt.claims',
  json_build_object('role', 'postgres')::text,
  true
);

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  provider_message_id,
  status,
  created_at
)
values
  (
    'f7720000-0000-4000-8000-000000000013',
    'f7710000-0000-4000-8000-000000000010',
    'in',
    'contact',
    'text',
    'Latest inbound body',
    'provider-preview-inbound',
    'received',
    pg_catalog.now()
  ),
  (
    'f7720000-0000-4000-8000-000000000014',
    'f7710000-0000-4000-8000-000000000010',
    'out',
    'system',
    'text',
    'Newer system notice',
    null,
    'sent',
    pg_catalog.now() + interval '1 minute'
  );

select lives_ok(
  $$
    update public.messages
    set
      edited_body_history = edited_body_history
        || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'body',
            body,
            'edited_at',
            pg_catalog.now()
          )
        ),
      body = 'Edited latest inbound',
      edited_at = pg_catalog.now()
    where id = 'f7720000-0000-4000-8000-000000000013'
  $$,
  'editing the latest inbound message succeeds'
);

select results_eq(
  $$
    select last_message_at, last_message_preview, unread_count
    from public.conversations
    where id = 'f7710000-0000-4000-8000-000000000010'
  $$,
  $$
    select created_at, 'Edited latest inbound'::text, 1
    from public.messages
    where id = 'f7720000-0000-4000-8000-000000000013'
  $$,
  'inbound edits refresh the latest non-system preview without changing time or unread count'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000003',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000001',
      'Not the author'
    )
  $$,
  '42501',
  'Only the message author can edit this message',
  'another visible user cannot edit the message'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000002',
      'Too late'
    )
  $$,
  '22023',
  'Message edit window has expired',
  'an expired message cannot be edited'
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000003',
      'Not text'
    )
  $$,
  '22023',
  'Message is not editable',
  'a non-text message cannot be edited'
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000008',
      'Inbound update'
    )
  $$,
  '22023',
  'Message is not editable',
  'an inbound message cannot be edited'
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000009',
      'System update'
    )
  $$,
  '22023',
  'Message is not editable',
  'a system message cannot be edited'
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000004',
      'Failed status'
    )
  $$,
  '22023',
  'Message is not editable',
  'a failed message cannot be edited'
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000005',
      'Queued status'
    )
  $$,
  '22023',
  'Message is not editable',
  'a queued message cannot be edited'
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000001',
      E' \n\t '
    )
  $$,
  '22023',
  'Edited body must contain 1 to 4096 characters',
  'a whitespace-only edited body is rejected'
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000001',
      pg_catalog.repeat('x', 4097)
    )
  $$,
  '22023',
  'Edited body must contain 1 to 4096 characters',
  'an edited body over 4096 characters is rejected'
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000007',
      'Missing provider id'
    )
  $$,
  '22023',
  'Message is not editable',
  'a message without a provider id cannot be edited'
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000006',
      'Unchanged body'
    )
  $$,
  '22023',
  'Edited body must differ from the current body',
  'an unchanged body is rejected'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000002',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    select public.edit_outbound_message(
      'f7720000-0000-4000-8000-000000000001',
      'Invisible'
    )
  $$,
  '42501',
  'Conversation is not visible',
  'a user cannot edit a message in an invisible conversation'
);

select throws_ok(
  $$
    select public.set_conversation_ai_paused(
      'f7710000-0000-4000-8000-000000000003',
      true
    )
  $$,
  '42501',
  'Conversation is not visible',
  'a user cannot pause AI on an invisible conversation'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.set_conversation_ai_paused(
      'f7710000-0000-4000-8000-000000000003',
      false
    )
  $$,
  'setting the existing AI pause state is a no-op'
);

select is(
  (
    select count(*)::integer
    from public.messages
    where conversation_id = 'f7710000-0000-4000-8000-000000000003'
      and sender_kind = 'system'
  )
  +
  (
    select count(*)::integer
    from public.activities
    where contact_id = 'f7700000-0000-4000-8000-000000000103'
      and type in ('ai_paused', 'ai_resumed')
  ),
  0,
  'an AI pause no-op creates no notice or activity'
);

select lives_ok(
  $$
    select public.set_conversation_ai_paused(
      'f7710000-0000-4000-8000-000000000003',
      true
    )
  $$,
  'the AI can be paused'
);

select results_eq(
  $$
    select body, sender_user_id
    from public.messages
    where conversation_id = 'f7710000-0000-4000-8000-000000000003'
      and sender_kind = 'system'
    order by seq desc
    limit 1
  $$,
  $$
    values (
      'Ana pausou a IA.'::text,
      'f7700000-0000-4000-8000-000000000001'::uuid
    )
  $$,
  'pausing creates the expected notice from the actor'
);

select results_eq(
  $$
    select actor_kind::text, actor_id
    from public.activities
    where contact_id = 'f7700000-0000-4000-8000-000000000103'
      and type = 'ai_paused'
  $$,
  $$
    values (
      'user'::text,
      'f7700000-0000-4000-8000-000000000001'::uuid
    )
  $$,
  'pausing records the user activity actor'
);

select lives_ok(
  $$
    select public.set_conversation_ai_paused(
      'f7710000-0000-4000-8000-000000000003',
      true
    )
  $$,
  'pausing an already paused conversation is a no-op'
);

select lives_ok(
  $$
    select public.set_conversation_ai_paused(
      'f7710000-0000-4000-8000-000000000003',
      false
    )
  $$,
  'the AI can be resumed'
);

select results_eq(
  $$
    select body, sender_user_id
    from public.messages
    where conversation_id = 'f7710000-0000-4000-8000-000000000003'
      and sender_kind = 'system'
    order by seq desc
    limit 1
  $$,
  $$
    values (
      'Ana devolveu a conversa à IA.'::text,
      'f7700000-0000-4000-8000-000000000001'::uuid
    )
  $$,
  'resuming creates the expected notice from the actor'
);

select is(
  (
    select count(*)::integer
    from public.messages
    where conversation_id = 'f7710000-0000-4000-8000-000000000003'
      and sender_kind = 'system'
  )
  +
  (
    select count(*)::integer
    from public.activities
    where contact_id = 'f7700000-0000-4000-8000-000000000103'
      and type in ('ai_paused', 'ai_resumed')
  ),
  4,
  'pause and resume create two notices and two activities total'
);

reset role;

select results_eq(
  $$
    select
      last_message_at,
      last_message_preview,
      last_message_direction::text,
      unread_count
    from public.conversations
    where id = 'f7710000-0000-4000-8000-000000000003'
  $$,
  $$
    values (
      '2026-12-13T00:00:00Z'::timestamptz,
      'before notice'::text,
      'in'::text,
      4
    )
  $$,
  'system notices leave conversation preview, direction and unread unchanged'
);

select results_eq(
  $$
    select first_response_at, last_outbound_at
    from public.contacts
    where id = 'f7700000-0000-4000-8000-000000000103'
  $$,
  $$
    values (
      '2026-12-12T20:00:00Z'::timestamptz,
      '2026-12-12T21:00:00Z'::timestamptz
    )
  $$,
  'system notices leave contact response metrics unchanged'
);

select is(
  (
    select count(*)::integer
    from public.claim_outbound_messages(
      (
        select id
        from public.channels
        where label = 'WhatsApp principal'
      ),
      100
    ) as claimed
    where claimed.sender_kind = 'system'
  ),
  0,
  'outbound claiming never returns system notices'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status
)
values (
  'f7710000-0000-4000-8000-000000000004',
  'out',
  'user',
  'f7700000-0000-4000-8000-000000000001',
  'text',
  'First manual reply',
  'queued'
);

select is(
  (
    select ai_paused
    from public.conversations
    where id = 'f7710000-0000-4000-8000-000000000004'
  ),
  true,
  'the first manual outbound message pauses the AI'
);

select is(
  (
    select body
    from public.messages
    where conversation_id = 'f7710000-0000-4000-8000-000000000004'
      and sender_kind = 'system'
  ),
  'Ana assumiu a conversa. A IA ficou pausada.',
  'takeover inserts the expected notice'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = 'f7700000-0000-4000-8000-000000000104'
      and type = 'ai_paused'
  ),
  1,
  'takeover creates one AI pause activity'
);

select results_eq(
  $$
    select actor_kind::text, actor_id, payload
    from public.activities
    where contact_id = 'f7700000-0000-4000-8000-000000000104'
      and type = 'ai_paused'
  $$,
  $$
    values (
      'user'::text,
      'f7700000-0000-4000-8000-000000000001'::uuid,
      '{"conversation_id":"f7710000-0000-4000-8000-000000000004"}'::jsonb
    )
  $$,
  'CRM takeover records the user actor'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  status
)
values (
  'f7710000-0000-4000-8000-000000000004',
  'out',
  'user',
  'f7700000-0000-4000-8000-000000000001',
  'text',
  'Second manual reply',
  'queued'
);

select is(
  (
    select count(*)::integer
    from public.messages
    where conversation_id = 'f7710000-0000-4000-8000-000000000004'
      and sender_kind = 'system'
  ),
  1,
  'a second manual message does not add a takeover notice'
);

reset role;

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  type,
  body,
  status
)
values
  (
    'f7710000-0000-4000-8000-000000000005',
    'out',
    'ai',
    'text',
    'AI reply',
    'sent'
  ),
  (
    'f7710000-0000-4000-8000-000000000006',
    'out',
    'automation',
    'text',
    'Automation reply',
    'sent'
  );

select results_eq(
  $$
    select ai_paused
    from public.conversations
    where id in (
      'f7710000-0000-4000-8000-000000000005',
      'f7710000-0000-4000-8000-000000000006'
    )
    order by id
  $$,
  $$
    values (false), (false)
  $$,
  'AI and automation messages do not trigger takeover'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  provider_message_id,
  status
)
values (
  'f7710000-0000-4000-8000-000000000008',
  'out',
  'user',
  null,
  'text',
  'Mensagem enviada pelo celular',
  'provider-phone-takeover',
  'sent'
);

select is(
  (
    select ai_paused
    from public.conversations
    where id = 'f7710000-0000-4000-8000-000000000008'
  ),
  true,
  'a phone-originated user message pauses the AI'
);

select results_eq(
  $$
    select body, sender_user_id
    from public.messages
    where conversation_id = 'f7710000-0000-4000-8000-000000000008'
      and sender_kind = 'system'
  $$,
  $$
    values (
      'Conversa assumida pelo celular da loja. A IA ficou pausada.'::text,
      null::uuid
    )
  $$,
  'phone takeover creates a notice without a user actor'
);

select results_eq(
  $$
    select actor_kind::text, actor_id, payload
    from public.activities
    where contact_id = 'f7700000-0000-4000-8000-000000000108'
      and type = 'ai_paused'
  $$,
  $$
    values (
      'system'::text,
      null::uuid,
      '{"conversation_id":"f7710000-0000-4000-8000-000000000008","source":"phone"}'::jsonb
    )
  $$,
  'phone takeover records a system activity with its source'
);

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      (
        select id
        from public.channels
        where label = 'WhatsApp principal'
      ),
      '{
        "providerMessageId":"provider-imported-takeover",
        "chatJid":"551199007110@s.whatsapp.net",
        "phoneE164":"+551199007110",
        "fromMe":true,
        "timestamp":"2026-12-13T00:00:00Z",
        "pushName":null,
        "type":"text",
        "body":"Imported phone reply",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb,
      true
    )
  ),
  true,
  'an imported fromMe message is inserted'
);

select is(
  (
    select conversation.ai_paused
    from public.conversations as conversation
    join public.contacts as contact on contact.id = conversation.contact_id
    where contact.wa_jid = '551199007110@s.whatsapp.net'
  ),
  false,
  'history-imported fromMe messages do not pause the AI'
);

select is(
  (
    select count(*)::integer
    from public.messages as message
    join public.conversations as conversation
      on conversation.id = message.conversation_id
    join public.contacts as contact on contact.id = conversation.contact_id
    where contact.wa_jid = '551199007110@s.whatsapp.net'
      and message.sender_kind = 'system'
  )
  +
  (
    select count(*)::integer
    from public.activities as activity
    join public.contacts as contact on contact.id = activity.contact_id
    where contact.wa_jid = '551199007110@s.whatsapp.net'
      and activity.type = 'ai_paused'
  ),
  0,
  'history imports create no takeover notice or activity'
);

insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  body,
  provider_message_id,
  status
)
values (
  'f7710000-0000-4000-8000-000000000009',
  'out',
  'user',
  'f7700000-0000-4000-8000-000000000001',
  'text',
  'Original CRM message',
  'provider-deduped-echo',
  'sent'
);

update public.conversations
set ai_paused = false
where id = 'f7710000-0000-4000-8000-000000000009';

select is(
  (
    select inserted
    from public.ingest_inbound_message(
      (
        select id
        from public.channels
        where label = 'WhatsApp principal'
      ),
      '{
        "providerMessageId":"provider-deduped-echo",
        "chatJid":"5511990007109@s.whatsapp.net",
        "phoneE164":"+5511990007109",
        "fromMe":true,
        "timestamp":"2026-12-13T00:00:00Z",
        "pushName":null,
        "type":"text",
        "body":"CRM echo",
        "caption":null,
        "media":null,
        "location":null,
        "quotedProviderMessageId":null,
        "adReferral":null
      }'::jsonb,
      false
    )
  ),
  false,
  'the fromMe echo of an existing CRM message is deduplicated'
);

select is(
  (
    select ai_paused
    from public.conversations
    where id = 'f7710000-0000-4000-8000-000000000009'
  ),
  false,
  'a deduplicated CRM echo does not trigger takeover'
);

select is(
  (
    select count(*)::integer
    from public.messages
    where conversation_id = 'f7710000-0000-4000-8000-000000000009'
      and sender_kind = 'system'
  ),
  1,
  'a deduplicated CRM echo does not add a second takeover notice'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.set_conversation_inbox(
      'f7710000-0000-4000-8000-000000000007',
      'other'
    )
  $$,
  'a visible conversation can be moved to Outros'
);

select results_eq(
  $$
    select
      activity.payload ->> 'to',
      activity.actor_kind::text,
      activity.actor_id,
      (
        select count(*)::integer
        from public.messages as message
        where message.conversation_id = 'f7710000-0000-4000-8000-000000000007'
          and message.sender_kind = 'system'
      )
    from public.activities as activity
    where activity.contact_id = 'f7700000-0000-4000-8000-000000000107'
      and activity.type = 'inbox_changed'
  $$,
  $$
    values (
      'other'::text,
      'user'::text,
      'f7700000-0000-4000-8000-000000000001'::uuid,
      0
    )
  $$,
  'moving inbox logs the destination without a system notice'
);

select lives_ok(
  $$
    select public.set_conversation_inbox(
      'f7710000-0000-4000-8000-000000000007',
      'other'
    )
  $$,
  'setting the current inbox is a no-op'
);

select is(
  (
    select count(*)::integer
    from public.activities
    where contact_id = 'f7700000-0000-4000-8000-000000000107'
      and type = 'inbox_changed'
  ),
  1,
  'inbox no-op creates no duplicate activity'
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(p_inbox => 'other')
    where conversation_id = 'f7710000-0000-4000-8000-000000000007'
  $$,
  $$
    values ('f7710000-0000-4000-8000-000000000007'::uuid)
  $$,
  'the inbox filter includes matching conversations'
);

select is(
  (
    select count(*)::integer
    from public.list_conversation_page_ids(p_inbox => 'sales')
    where conversation_id = 'f7710000-0000-4000-8000-000000000007'
  ),
  0,
  'the inbox filter excludes conversations in the other inbox'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000002',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    select public.set_conversation_inbox(
      'f7710000-0000-4000-8000-000000000007',
      'sales'
    )
  $$,
  '42501',
  'Conversation is not visible',
  'an invisible conversation cannot be moved'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7700000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    update public.conversations
    set ai_paused = true
    where id = 'f7710000-0000-4000-8000-000000000007'
  $$,
  '42501',
  'permission denied for table conversations',
  'authenticated users cannot directly update ai_paused'
);

select throws_ok(
  $$
    update public.conversations
    set inbox = 'sales'
    where id = 'f7710000-0000-4000-8000-000000000007'
  $$,
  '42501',
  'permission denied for table conversations',
  'authenticated users cannot directly update inbox'
);

select lives_ok(
  $$
    update public.conversations
    set unread_count = 0
    where id = 'f7710000-0000-4000-8000-000000000007'
  $$,
  'authenticated users retain direct unread_count updates'
);

select * from finish();
rollback;
