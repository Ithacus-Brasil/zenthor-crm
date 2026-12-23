begin;

select plan(7);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7500000-0000-4000-8000-000000000001',
    'media-retry-owner@example.test',
    '{"role":"seller"}',
    '{"full_name":"Media Retry Owner"}'
  ),
  (
    'f7500000-0000-4000-8000-000000000002',
    'media-retry-other@example.test',
    '{"role":"seller"}',
    '{"full_name":"Media Retry Other"}'
  );

insert into public.contacts (id, name, assignee_kind, assignee_user_id)
values (
  'f7500000-0000-4000-8000-000000000101',
  'Media Retry Contact',
  'user',
  'f7500000-0000-4000-8000-000000000001'
);

insert into public.conversations (id, channel_id, contact_id)
select
  'f7510000-0000-4000-8000-000000000001',
  channel.id,
  'f7500000-0000-4000-8000-000000000101'
from public.channels as channel
where channel.label = 'WhatsApp principal';

insert into public.messages (
  id,
  conversation_id,
  direction,
  sender_kind,
  sender_user_id,
  type,
  media_path,
  media_status,
  status
)
values
  (
    'f7520000-0000-4000-8000-000000000001',
    'f7510000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7500000-0000-4000-8000-000000000001',
    'document',
    'f7510000-0000-4000-8000-000000000001/failed.pdf',
    'ready',
    'failed'
  ),
  (
    'f7520000-0000-4000-8000-000000000002',
    'f7510000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7500000-0000-4000-8000-000000000001',
    'document',
    'f7510000-0000-4000-8000-000000000001/sent.pdf',
    'ready',
    'sent'
  ),
  (
    'f7520000-0000-4000-8000-000000000003',
    'f7510000-0000-4000-8000-000000000001',
    'out',
    'user',
    'f7500000-0000-4000-8000-000000000001',
    'document',
    'f7510000-0000-4000-8000-000000000001/deleted.pdf',
    'ready',
    'failed'
  );

insert into storage.objects (bucket_id, name, owner_id, owner, metadata)
values
  (
    'media',
    'f7510000-0000-4000-8000-000000000001/unreferenced.png',
    'f7500000-0000-4000-8000-000000000001',
    'f7500000-0000-4000-8000-000000000001',
    '{}'
  ),
  (
    'media',
    'f7510000-0000-4000-8000-000000000001/failed.pdf',
    'f7500000-0000-4000-8000-000000000001',
    'f7500000-0000-4000-8000-000000000001',
    '{}'
  ),
  (
    'media',
    'f7510000-0000-4000-8000-000000000001/sent.pdf',
    'f7500000-0000-4000-8000-000000000001',
    'f7500000-0000-4000-8000-000000000001',
    '{}'
  ),
  (
    'media',
    'f7510000-0000-4000-8000-000000000001/deleted.pdf',
    'f7500000-0000-4000-8000-000000000001',
    'f7500000-0000-4000-8000-000000000001',
    '{}'
  ),
  (
    'media',
    'f7510000-0000-4000-8000-000000000001/other-user.png',
    'f7500000-0000-4000-8000-000000000002',
    'f7500000-0000-4000-8000-000000000002',
    '{}'
  );

insert into public.message_deleted_contents (
  message_id,
  media_path,
  deleted_at
)
values (
  'f7520000-0000-4000-8000-000000000003',
  'f7510000-0000-4000-8000-000000000001/deleted.pdf',
  pg_catalog.now()
);
update public.messages
set media_path = null,
    deleted_at = pg_catalog.now(),
    deleted_by_kind = 'user'
where id = 'f7520000-0000-4000-8000-000000000003';

set local role authenticated;
select set_config(
  'request.jwt.claim.sub',
  'f7500000-0000-4000-8000-000000000001',
  true
);
select set_config('storage.allow_update_query', 'true', true);

select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'media'
      and name = 'f7510000-0000-4000-8000-000000000001/unreferenced.png'
  ),
  1,
  'uploader can read their own unreferenced media object'
);

select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'media'
      and name = 'f7510000-0000-4000-8000-000000000001/other-user.png'
  ),
  0,
  'uploader cannot read a colleague’s unreferenced media object'
);

update storage.objects
set metadata = metadata || '{"retry":"true"}'::jsonb
where bucket_id = 'media'
  and name in (
    'f7510000-0000-4000-8000-000000000001/unreferenced.png',
    'f7510000-0000-4000-8000-000000000001/failed.pdf',
    'f7510000-0000-4000-8000-000000000001/sent.pdf',
    'f7510000-0000-4000-8000-000000000001/deleted.pdf',
    'f7510000-0000-4000-8000-000000000001/other-user.png'
  );

reset role;

select is(
  (
    select metadata ? 'retry'
    from storage.objects
    where name = 'f7510000-0000-4000-8000-000000000001/unreferenced.png'
  ),
  true,
  'uploader can replace their own unreferenced media object'
);

select is(
  (
    select metadata ? 'retry'
    from storage.objects
    where name = 'f7510000-0000-4000-8000-000000000001/failed.pdf'
  ),
  true,
  'uploader can replace their own failed outbound media object'
);

select is(
  (
    select metadata ? 'retry'
    from storage.objects
    where name = 'f7510000-0000-4000-8000-000000000001/sent.pdf'
  ),
  false,
  'uploader cannot replace media referenced by a sent message'
);

select is(
  (
    select metadata ? 'retry'
    from storage.objects
    where name = 'f7510000-0000-4000-8000-000000000001/deleted.pdf'
  ),
  false,
  'uploader cannot replace media retained for a deleted message'
);

select is(
  (
    select metadata ? 'retry'
    from storage.objects
    where name = 'f7510000-0000-4000-8000-000000000001/other-user.png'
  ),
  false,
  'uploader cannot replace another user’s object'
);

select * from finish();
rollback;
