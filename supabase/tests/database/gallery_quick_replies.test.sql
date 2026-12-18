begin;

select plan(18);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7600000-0000-4000-8000-000000000001',
    'gallery-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Gallery Seller"}'
  ),
  (
    'f7600000-0000-4000-8000-000000000002',
    'gallery-other-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Gallery Other Seller"}'
  ),
  (
    'f7600000-0000-4000-8000-000000000003',
    'gallery-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Gallery Manager"}'
  );

insert into public.contacts (id, name, assignee_kind, assignee_user_id)
values
  (
    'f7600000-0000-4000-8000-000000000101',
    'Gallery Visible Contact',
    'user',
    'f7600000-0000-4000-8000-000000000001'
  ),
  (
    'f7600000-0000-4000-8000-000000000102',
    'Gallery Invisible Contact',
    'user',
    'f7600000-0000-4000-8000-000000000002'
  );

insert into public.conversations (id, channel_id, contact_id)
select conversation.id, channel.id, conversation.contact_id
from (
  values
    (
      'f7610000-0000-4000-8000-000000000001'::uuid,
      'f7600000-0000-4000-8000-000000000101'::uuid
    ),
    (
      'f7610000-0000-4000-8000-000000000002'::uuid,
      'f7600000-0000-4000-8000-000000000102'::uuid
    )
) as conversation(id, contact_id)
cross join lateral (
  select id
  from public.channels
  where label = 'WhatsApp principal'
) as channel;

insert into public.products (id, brand, model, version)
values (
  'f7620000-0000-4000-8000-000000000001',
  'Zenthor',
  'ZTX',
  'Premium'
);

insert into public.product_media (
  id,
  product_id,
  storage_path,
  mime,
  kind,
  position
)
values (
  'f7630000-0000-4000-8000-000000000001',
  'f7620000-0000-4000-8000-000000000001',
  'products/f7620000-0000-4000-8000-000000000001/photo.png',
  'image/png',
  'image',
  0
);

insert into public.quick_replies (id, shortcut, title, body)
values (
  'f7640000-0000-4000-8000-000000000001',
  'boas-vindas',
  'Boas-vindas',
  'Olá, {name}!'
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
    'f7600000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select results_eq(
  $$
    select id
    from public.product_media
    where id = 'f7630000-0000-4000-8000-000000000001'
  $$,
  $$
    values ('f7630000-0000-4000-8000-000000000001'::uuid)
  $$,
  'a seller can select inventory media'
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
      source_media_id
    )
    values (
      'f7610000-0000-4000-8000-000000000001',
      'f7650000-0000-4000-8000-000000000001',
      'out',
      'user',
      'f7600000-0000-4000-8000-000000000001',
      'queued',
      'f7630000-0000-4000-8000-000000000001'
    )
  $$,
  'a seller can send gallery media in a visible conversation'
);

select is(
  (
    select type::text
    from public.messages
    where client_id = 'f7650000-0000-4000-8000-000000000001'
  ),
  'image',
  'gallery image type is copied from product media'
);

select is(
  (
    select media_mime
    from public.messages
    where client_id = 'f7650000-0000-4000-8000-000000000001'
  ),
  'image/png',
  'gallery mime is copied from product media'
);

select is(
  (
    select media_status::text
    from public.messages
    where client_id = 'f7650000-0000-4000-8000-000000000001'
  ),
  'ready',
  'gallery messages are ready without uploading'
);

select ok(
  (
    select media_path is null
    from public.messages
    where client_id = 'f7650000-0000-4000-8000-000000000001'
  ),
  'gallery messages do not store chat media paths'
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
      source_media_id,
      media_path
    )
    values (
      'f7610000-0000-4000-8000-000000000001',
      'f7650000-0000-4000-8000-000000000002',
      'out',
      'user',
      'f7600000-0000-4000-8000-000000000001',
      'queued',
      'f7630000-0000-4000-8000-000000000001',
      'f7610000-0000-4000-8000-000000000001/photo.png'
    )
  $$,
  '42501',
  'Gallery media cannot include a chat media path',
  'gallery references cannot include an uploaded media path'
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
      'f7610000-0000-4000-8000-000000000001',
      'f7650000-0000-4000-8000-000000000003',
      'out',
      'user',
      'f7600000-0000-4000-8000-000000000001',
      'queued',
      'f7630000-0000-4000-8000-000000000099'
    )
  $$,
  '23503',
  'Source media does not exist',
  'unknown gallery media is rejected'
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
      'f7610000-0000-4000-8000-000000000001',
      'f7650000-0000-4000-8000-000000000004',
      'in',
      'user',
      'f7600000-0000-4000-8000-000000000001',
      'queued',
      'f7630000-0000-4000-8000-000000000001'
    )
  $$,
  '42501',
  'Gallery media messages must be outbound',
  'gallery media must be outbound'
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
      'f7610000-0000-4000-8000-000000000002',
      'f7650000-0000-4000-8000-000000000005',
      'out',
      'user',
      'f7600000-0000-4000-8000-000000000001',
      'queued',
      'f7630000-0000-4000-8000-000000000001'
    )
  $$,
  '23503',
  'Conversation does not exist',
  'a seller cannot send gallery media in an invisible conversation'
);

select results_eq(
  $$
    select id
    from public.quick_replies
    where id = 'f7640000-0000-4000-8000-000000000001'
  $$,
  $$
    values ('f7640000-0000-4000-8000-000000000001'::uuid)
  $$,
  'a seller can select quick replies'
);

select throws_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('seller-insert', 'Seller insert', 'Not allowed')
  $$,
  '42501',
  null,
  'a seller cannot insert quick replies'
);

update public.quick_replies
set body = 'Changed by seller'
where id = 'f7640000-0000-4000-8000-000000000001';

select is(
  (
    select body
    from public.quick_replies
    where id = 'f7640000-0000-4000-8000-000000000001'
  ),
  'Olá, {name}!',
  'a seller cannot update quick replies'
);

delete from public.quick_replies
where id = 'f7640000-0000-4000-8000-000000000001';

select ok(
  exists (
    select 1
    from public.quick_replies
    where id = 'f7640000-0000-4000-8000-000000000001'
  ),
  'a seller cannot delete quick replies'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7600000-0000-4000-8000-000000000003',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    insert into public.quick_replies (shortcut, title, body)
    values ('gestora', 'Gestora', 'Mensagem')
  $$,
  'a manager can insert quick replies'
);

update public.quick_replies
set body = 'Mensagem atualizada'
where shortcut = 'gestora';

select is(
  (
    select body
    from public.quick_replies
    where shortcut = 'gestora'
  ),
  'Mensagem atualizada',
  'a manager can update quick replies'
);

delete from public.quick_replies
where shortcut = 'gestora';

select is(
  (
    select count(*)::integer
    from public.quick_replies
    where shortcut = 'gestora'
  ),
  0,
  'a manager can delete quick replies'
);

select * from finish();
rollback;
