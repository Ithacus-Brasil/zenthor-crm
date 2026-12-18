begin;

select plan(15);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7400000-0000-4000-8000-000000000001',
    'conversation-search-owner@example.test',
    '{"role":"seller"}',
    '{"full_name":"Conversation Search Owner"}'
  ),
  (
    'f7400000-0000-4000-8000-000000000002',
    'conversation-search-other@example.test',
    '{"role":"seller"}',
    '{"full_name":"Conversation Search Other"}'
  ),
  (
    'f7400000-0000-4000-8000-000000000003',
    'conversation-search-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Conversation Search Admin"}'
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
    'f7400000-0000-4000-8000-000000000101',
    'Unique Search Contact',
    '+5511991234567',
    'user',
    'f7400000-0000-4000-8000-000000000001'
  ),
  (
    'f7400000-0000-4000-8000-000000000102',
    'Private Search Contact',
    '+5511997654321',
    'user',
    'f7400000-0000-4000-8000-000000000002'
  ),
  (
    'f7400000-0000-4000-8000-000000000103',
    'Second Search Contact',
    '+5511990000000',
    'user',
    'f7400000-0000-4000-8000-000000000001'
  ),
  (
    'f7400000-0000-4000-8000-000000000104',
    'Active AI Contact',
    '+5511990000001',
    'ai',
    null
  ),
  (
    'f7400000-0000-4000-8000-000000000105',
    'Paused AI Contact',
    '+5511990000002',
    'ai',
    null
  ),
  (
    'f7400000-0000-4000-8000-000000000106',
    'Anonymized Body Contact',
    '+5511990000003',
    'user',
    'f7400000-0000-4000-8000-000000000003'
  );

insert into public.conversations (id, channel_id, contact_id)
select conversation.id, channel.id, conversation.contact_id
from (
  values
    (
      'f7410000-0000-4000-8000-000000000001'::uuid,
      'f7400000-0000-4000-8000-000000000101'::uuid
    ),
    (
      'f7410000-0000-4000-8000-000000000002'::uuid,
      'f7400000-0000-4000-8000-000000000102'::uuid
    ),
    (
      'f7410000-0000-4000-8000-000000000003'::uuid,
      'f7400000-0000-4000-8000-000000000103'::uuid
    ),
    (
      'f7410000-0000-4000-8000-000000000004'::uuid,
      'f7400000-0000-4000-8000-000000000104'::uuid
    ),
    (
      'f7410000-0000-4000-8000-000000000005'::uuid,
      'f7400000-0000-4000-8000-000000000105'::uuid
    ),
    (
      'f7410000-0000-4000-8000-000000000006'::uuid,
      'f7400000-0000-4000-8000-000000000106'::uuid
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
  type,
  body,
  status
)
values
  (
    'f7420000-0000-4000-8000-000000000001',
    'f7410000-0000-4000-8000-000000000001',
    'in',
    'contact',
    'text',
    'Pesquisa autonomia elétrica',
    'received'
  ),
  (
    'f7420000-0000-4000-8000-000000000002',
    'f7410000-0000-4000-8000-000000000002',
    'in',
    'contact',
    'text',
    'Pesquisa autonomia elétrica privada',
    'received'
  ),
  (
    'f7420000-0000-4000-8000-000000000003',
    'f7410000-0000-4000-8000-000000000003',
    'in',
    'contact',
    'text',
    'MZ: 50% confirmed for line_item',
    'received'
  ),
  (
    'f7420000-0000-4000-8000-000000000004',
    'f7410000-0000-4000-8000-000000000006',
    'in',
    'contact',
    'text',
    'hidden body marker for anonymized contact',
    'received'
  );

update public.conversations
set last_message_at = case id
  when 'f7410000-0000-4000-8000-000000000001'
    then '2026-12-12T10:00:00Z'::timestamptz
  when 'f7410000-0000-4000-8000-000000000002'
    then '2026-12-12T11:00:00Z'::timestamptz
  else '2026-12-12T09:00:00Z'::timestamptz
end;

update public.conversations
set ai_paused = true
where id = 'f7410000-0000-4000-8000-000000000005';

select set_config(
  'app.anonymizing_contact',
  'f7400000-0000-4000-8000-000000000106',
  true
);
update public.contacts
set anonymized_at = pg_catalog.now()
where id = 'f7400000-0000-4000-8000-000000000106';
select set_config('app.anonymizing_contact', '', true);

select is(
  (
    select procedure.prosecdef
    from pg_catalog.pg_proc as procedure
    where procedure.oid =
      'public.list_conversation_page_ids(text,text,text,uuid,boolean,text,uuid,public.source_type,timestamptz,uuid,integer,public.inbox_kind)'::pg_catalog.regprocedure
  ),
  false,
  'list_conversation_page_ids runs as the authenticated caller'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.list_conversation_page_ids(text,text,text,uuid,boolean,text,uuid,public.source_type,timestamptz,uuid,integer,public.inbox_kind)',
    'EXECUTE'
  )
  and not has_function_privilege(
    'anon',
    'public.list_conversation_page_ids(text,text,text,uuid,boolean,text,uuid,public.source_type,timestamptz,uuid,integer,public.inbox_kind)',
    'EXECUTE'
  ),
  'only authenticated users can execute conversation list search'
);

select is(
  (
    select procedure.prosecdef
    from pg_catalog.pg_proc as procedure
    where procedure.oid =
      'private.conversation_ids_matching_message_body(text,public.inbox_kind)'::pg_catalog.regprocedure
  ),
  true,
  'message body matcher runs as its owner'
);

select ok(
  has_schema_privilege('authenticated', 'private', 'USAGE')
  and has_function_privilege(
    'authenticated',
    'private.conversation_ids_matching_message_body(text,public.inbox_kind)',
    'EXECUTE'
  )
  and not has_schema_privilege('anon', 'private', 'USAGE')
  and not has_function_privilege(
    'anon',
    'private.conversation_ids_matching_message_body(text,public.inbox_kind)',
    'EXECUTE'
  ),
  'authenticated can use the private matcher while anon cannot'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7400000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_query => 'Unique Search',
      p_phone_digits => null
    )
  $$,
  $$
    values ('f7410000-0000-4000-8000-000000000001'::uuid)
  $$,
  'contact name search returns a visible conversation'
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_query => 'autonomia elétrica',
      p_phone_digits => null
    )
  $$,
  $$
    values ('f7410000-0000-4000-8000-000000000001'::uuid)
  $$,
  'message search returns only conversations visible to the seller'
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_query => '',
      p_phone_digits => '5511991234567'
    )
  $$,
  $$
    values ('f7410000-0000-4000-8000-000000000001'::uuid)
  $$,
  'phone digit search returns a visible conversation'
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_limit => 1
    )
  $$,
  $$
    values ('f7410000-0000-4000-8000-000000000001'::uuid)
  $$,
  'conversation pages are sorted by last message and respect RLS'
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_cursor_at => '2026-12-12T10:00:00Z',
      p_cursor_id => 'f7410000-0000-4000-8000-000000000001',
      p_limit => 1
    )
  $$,
  $$
    values ('f7410000-0000-4000-8000-000000000003'::uuid)
  $$,
  'conversation keyset pagination advances from the last visible row'
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_focus => 'ai'
    )
  $$,
  $$
    values ('f7410000-0000-4000-8000-000000000004'::uuid)
  $$,
  'AI focus excludes conversations whose AI is paused'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7400000-0000-4000-8000-000000000003',
    'role',
    'authenticated'
  )::text,
  true
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_query => 'autonomia elétrica',
      p_phone_digits => null
    )
    order by conversation_id
  $$,
  $$
    values
      ('f7410000-0000-4000-8000-000000000001'::uuid),
      ('f7410000-0000-4000-8000-000000000002'::uuid)
    order by 1
  $$,
  'admin body-only search returns both matching conversations'
);

select is(
  (
    select count(*)::integer
    from public.list_conversation_page_ids(
      p_query => 'hidden body marker',
      p_phone_digits => null
    )
  ),
  0,
  'search excludes messages belonging to anonymized contacts'
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_query => '50%',
      p_phone_digits => null
    )
  $$,
  $$
    values ('f7410000-0000-4000-8000-000000000003'::uuid)
  $$,
  'percent in a long query is matched literally'
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_query => 'line_item',
      p_phone_digits => null
    )
  $$,
  $$
    values ('f7410000-0000-4000-8000-000000000003'::uuid)
  $$,
  'underscore in a long query is matched literally'
);

select results_eq(
  $$
    select conversation_id
    from public.list_conversation_page_ids(
      p_query => 'MZ',
      p_phone_digits => null
    )
  $$,
  $$
    values ('f7410000-0000-4000-8000-000000000003'::uuid)
  $$,
  'two-character message search remains supported'
);

select * from finish();
rollback;
