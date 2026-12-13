begin;

select plan(3);

select has_column(
  'public',
  'messages',
  'media_file_name',
  'messages preserves original media file names'
);

select ok(
  has_column_privilege(
    'authenticated',
    'public.messages',
    'media_file_name',
    'INSERT'
  ),
  'authenticated can insert media_file_name'
);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values (
  'f7400000-0000-4000-8000-000000000001',
  'media-filename-owner@example.test',
  '{"role":"seller"}',
  '{"full_name":"Media Filename Owner"}'
);

insert into public.contacts (id, name, assignee_kind, assignee_user_id)
values (
  'f7400000-0000-4000-8000-000000000101',
  'Media Filename Contact',
  'user',
  'f7400000-0000-4000-8000-000000000001'
);

insert into public.conversations (id, channel_id, contact_id)
select
  'f7410000-0000-4000-8000-000000000001',
  channel.id,
  'f7400000-0000-4000-8000-000000000101'
from public.channels as channel
where channel.label = 'WhatsApp principal';

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  'f7400000-0000-4000-8000-000000000001',
  true
);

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
  media_file_name,
  media_mime,
  media_size,
  media_status
)
values (
  'f7410000-0000-4000-8000-000000000001',
  'f7420000-0000-4000-8000-000000000001',
  'out',
  'user',
  'f7400000-0000-4000-8000-000000000001',
  'queued',
  'document',
  'Comprovante',
  'f7410000-0000-4000-8000-000000000001/uuid.pdf',
  'contrato-original.pdf',
  'application/pdf',
  120,
  'ready'
);

reset role;

select is(
  (
    select media_file_name
    from public.messages
    where client_id = 'f7420000-0000-4000-8000-000000000001'
  ),
  'contrato-original.pdf',
  'outbound media filename round-trips through authenticated insert'
);

select * from finish();
rollback;
