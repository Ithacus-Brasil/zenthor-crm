begin;

select plan(3);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7300000-0000-4000-8000-000000000001',
    'media-cleanup-owner@example.test',
    '{"role":"seller"}',
    '{"full_name":"Media Cleanup Owner"}'
  ),
  (
    'f7300000-0000-4000-8000-000000000002',
    'media-cleanup-other@example.test',
    '{"role":"seller"}',
    '{"full_name":"Media Cleanup Other"}'
  );

insert into public.contacts (id, name, assignee_kind, assignee_user_id)
values (
  'f7300000-0000-4000-8000-000000000101',
  'Media Cleanup Contact',
  'user',
  'f7300000-0000-4000-8000-000000000001'
);

insert into public.conversations (id, channel_id, contact_id)
select
  'f7310000-0000-4000-8000-000000000001',
  channel.id,
  'f7300000-0000-4000-8000-000000000101'
from public.channels as channel
where channel.label = 'WhatsApp principal';

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  type,
  media_path,
  media_status,
  status
)
values (
  'f7320000-0000-4000-8000-000000000001',
  'f7310000-0000-4000-8000-000000000001',
  'in',
  'contact',
  'document',
  'f7310000-0000-4000-8000-000000000001/referenced.pdf',
  'ready',
  'received'
);

insert into storage.objects (bucket_id, name, owner_id, owner)
values
  (
    'media',
    'f7310000-0000-4000-8000-000000000001/unreferenced.png',
    'f7300000-0000-4000-8000-000000000001',
    'f7300000-0000-4000-8000-000000000001'
  ),
  (
    'media',
    'f7310000-0000-4000-8000-000000000001/referenced.pdf',
    'f7300000-0000-4000-8000-000000000001',
    'f7300000-0000-4000-8000-000000000001'
  ),
  (
    'media',
    'f7310000-0000-4000-8000-000000000001/other-user.png',
    'f7300000-0000-4000-8000-000000000002',
    'f7300000-0000-4000-8000-000000000002'
  );

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  'f7300000-0000-4000-8000-000000000001',
  true
);
select set_config('storage.allow_delete_query', 'true', true);

delete from storage.objects
where bucket_id = 'media'
  and name = 'f7310000-0000-4000-8000-000000000001/unreferenced.png';

delete from storage.objects
where bucket_id = 'media'
  and name = 'f7310000-0000-4000-8000-000000000001/referenced.pdf';

delete from storage.objects
where bucket_id = 'media'
  and name = 'f7310000-0000-4000-8000-000000000001/other-user.png';

reset role;

select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'media'
      and name = 'f7310000-0000-4000-8000-000000000001/unreferenced.png'
  ),
  0,
  'uploader can delete their own unreferenced media object'
);

select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'media'
      and name = 'f7310000-0000-4000-8000-000000000001/referenced.pdf'
  ),
  1,
  'uploader cannot delete media referenced by a message'
);

select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'media'
      and name = 'f7310000-0000-4000-8000-000000000001/other-user.png'
  ),
  1,
  'uploader cannot delete another user’s media object'
);

select * from finish();
rollback;
