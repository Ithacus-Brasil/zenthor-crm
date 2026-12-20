begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.start_conversation(uuid,text,text)',
    'EXECUTE'
  ),
  'authenticated users can execute start_conversation'
);
select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.start_conversation(uuid,text,text)',
    'EXECUTE'
  ),
  'anonymous users cannot execute start_conversation'
);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'c9100000-0000-4000-8000-000000000001',
    'conversation-start-seller-a@example.test',
    '{"role":"seller"}',
    '{"full_name":"Conversation Start Seller A"}'
  ),
  (
    'c9100000-0000-4000-8000-000000000002',
    'conversation-start-seller-b@example.test',
    '{"role":"seller"}',
    '{"full_name":"Conversation Start Seller B"}'
  ),
  (
    'c9100000-0000-4000-8000-000000000003',
    'conversation-start-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Conversation Start Admin"}'
  );

insert into public.contacts (
  id,
  name,
  phone_e164,
  assignee_kind,
  assignee_user_id,
  anonymized_at,
  opt_out,
  opt_out_at,
  automations_paused
)
values
  (
    'c9100000-0000-4000-8000-000000000101',
    'Visible existing contact',
    '+5562999990101',
    'user',
    'c9100000-0000-4000-8000-000000000001',
    null,
    false,
    null,
    false
  ),
  (
    'c9100000-0000-4000-8000-000000000102',
    'Another seller contact',
    '+5562999990102',
    'user',
    'c9100000-0000-4000-8000-000000000002',
    null,
    false,
    null,
    false
  ),
  (
    'c9100000-0000-4000-8000-000000000103',
    'Contact without phone',
    null,
    'user',
    'c9100000-0000-4000-8000-000000000001',
    null,
    false,
    null,
    false
  ),
  (
    'c9100000-0000-4000-8000-000000000104',
    null,
    null,
    'user',
    'c9100000-0000-4000-8000-000000000001',
    pg_catalog.now(),
    true,
    pg_catalog.now(),
    true
  );

insert into public.conversations (id, channel_id, contact_id, inbox)
select
  'c9110000-0000-4000-8000-000000000101',
  channel.id,
  'c9100000-0000-4000-8000-000000000101',
  'other'
from public.channels as channel
order by channel.created_at, channel.id
limit 1;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"c9100000-0000-4000-8000-000000000004","role":"authenticated"}',
  true
);
select throws_ok(
  $$
    select public.start_conversation(
      null,
      '+5562999990201',
      'No profile'
    )
  $$,
  '42501',
  'not_authenticated',
  'a user without an active profile cannot start a conversation'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"c9100000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);
select throws_ok(
  $$select public.start_conversation(null, null, null)$$,
  '22023',
  'contact_or_phone_required',
  'a contact id or phone is required'
);
select throws_ok(
  $$
    select public.start_conversation(
      'c9100000-0000-4000-8000-000000000101',
      '+5562999990201',
      null
    )
  $$,
  '22023',
  'contact_or_phone_required',
  'a contact id and phone cannot be provided together'
);
select throws_ok(
  $$select public.start_conversation(null, 'invalid', null)$$,
  '22023',
  'invalid_phone',
  'a new contact phone must be E.164'
);

select set_config(
  'test.conversation_start.created_conversation',
  public.start_conversation(null, '+5562999990201', 'New lead')::text,
  true
);
select is(
  (
    select contact.assignee_user_id
    from public.contacts as contact
    where contact.phone_e164 = '+5562999990201'
  ),
  'c9100000-0000-4000-8000-000000000001'::uuid,
  'a new phone contact is assigned to the current seller'
);
select is(
  (
    select stage.system_kind::text
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.phone_e164 = '+5562999990201'
  ),
  'new_lead',
  'a new phone contact enters the active new-lead stage'
);
select is(
  (
    select conversation.inbox::text
    from public.conversations as conversation
    where conversation.id = current_setting(
      'test.conversation_start.created_conversation'
    )::uuid
  ),
  'sales',
  'a new conversation uses the sales inbox'
);
select is(
  public.start_conversation(null, '+5562999990201', 'New lead')::text,
  current_setting('test.conversation_start.created_conversation'),
  'repeating the phone call returns the same conversation id'
);
select is(
  (
    select count(*)
    from public.contacts as contact
    where contact.phone_e164 = '+5562999990201'
  ),
  1::bigint,
  'repeating the phone call does not create another contact'
);
select is(
  (
    select count(*)
    from public.conversations as conversation
    join public.contacts as contact
      on contact.id = conversation.contact_id
    where contact.phone_e164 = '+5562999990201'
  ),
  1::bigint,
  'repeating the phone call does not create another conversation'
);

select is(
  public.start_conversation(
    'c9100000-0000-4000-8000-000000000101'
  )::text,
  'c9110000-0000-4000-8000-000000000101',
  'starting by visible contact id returns its existing conversation'
);
select is(
  (
    select conversation.inbox::text
    from public.conversations as conversation
    where conversation.id = 'c9110000-0000-4000-8000-000000000101'
  ),
  'other',
  'an existing other-inbox conversation remains unchanged'
);
select throws_ok(
  $$
    select public.start_conversation(
      'c9100000-0000-4000-8000-000000000102'
    )
  $$,
  '42501',
  'contact_not_visible',
  'a seller cannot start a conversation for another seller contact'
);
select throws_ok(
  $$
    select public.start_conversation(
      null,
      '+5562999990102',
      null
    )
  $$,
  '42501',
  'contact_not_visible',
  'phone lookup does not reveal another seller contact'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"c9100000-0000-4000-8000-000000000003","role":"authenticated"}',
  true
);
select lives_ok(
  $$
    select public.start_conversation(
      'c9100000-0000-4000-8000-000000000102'
    )
  $$,
  'an admin can start a conversation for another seller contact'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"c9100000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);
select throws_ok(
  $$
    select public.start_conversation(
      'c9100000-0000-4000-8000-000000000104'
    )
  $$,
  '22023',
  'contact_anonymized',
  'anonymized contacts cannot start conversations'
);
select throws_ok(
  $$
    select public.start_conversation(
      'c9100000-0000-4000-8000-000000000103'
    )
  $$,
  '22023',
  'contact_without_phone',
  'a contact without a phone cannot start a conversation'
);

reset role;
delete from public.conversations;
delete from public.channels;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"c9100000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);
select throws_ok(
  $$
    select public.start_conversation(
      'c9100000-0000-4000-8000-000000000101'
    )
  $$,
  '22023',
  'no_channel',
  'starting a conversation fails when no channel exists'
);

select * from finish();
rollback;
