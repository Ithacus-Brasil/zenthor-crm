begin;

select plan(39);

select has_table(
  'public',
  'saved_files',
  'saved files are stored in a dedicated table'
);
select has_column(
  'public',
  'messages',
  'saved_file_id',
  'messages can reference a saved file'
);
select ok(
  has_column_privilege(
    'authenticated',
    'public.messages',
    'saved_file_id',
    'INSERT'
  ),
  'authenticated can insert a saved file reference'
);
select ok(
  exists (select 1 from storage.buckets where id = 'files'),
  'the private files bucket exists'
);
select is(
  (select public from storage.buckets where id = 'files'),
  false,
  'the files bucket is private'
);
select is(
  (select file_size_limit from storage.buckets where id = 'files'),
  52428800::bigint,
  'the files bucket has a 50 MB limit'
);
select is(
  (select allowed_mime_types from storage.buckets where id = 'files'),
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/3gpp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/plain'
  ]::text[],
  'the files bucket accepts only the specified MIME types'
);
select ok(
  has_function_privilege(
    'authenticated',
    'public.saved_file_send_counts()',
    'EXECUTE'
  ),
  'authenticated roles can execute saved file send counts'
);
select ok(
  not has_function_privilege(
    'anon',
    'public.saved_file_send_counts()',
    'EXECUTE'
  ),
  'anonymous users cannot execute saved file send counts'
);

insert into public.roles (key, name_pt, is_system)
values ('saved_files_viewer', 'Leitura de arquivos', false);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7910000-0000-4000-8000-000000000001',
    'saved-files-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Saved Files Manager"}'
  ),
  (
    'f7910000-0000-4000-8000-000000000002',
    'saved-files-seller@example.test',
    '{"role":"saved_files_viewer"}',
    '{"full_name":"Saved Files Viewer"}'
  );

insert into public.contacts (
  id,
  name,
  assignee_kind,
  assignee_user_id
)
values (
  'f7910000-0000-4000-8000-000000000101',
  'Saved Files Contact',
  'user',
  'f7910000-0000-4000-8000-000000000001'
);

insert into public.conversations (id, channel_id, contact_id)
select
  'f7910000-0000-4000-8000-000000000201',
  channel.id,
  'f7910000-0000-4000-8000-000000000101'
from public.channels as channel
where channel.label = 'WhatsApp principal';

insert into public.products (id, brand, model)
values (
  'f7910000-0000-4000-8000-000000000301',
  'Saved Files',
  'Test Model'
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
  'f7910000-0000-4000-8000-000000000302',
  'f7910000-0000-4000-8000-000000000301',
  'products/f7910000-0000-4000-8000-000000000301/source.jpg',
  'image/jpeg',
  'image',
  0
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7910000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    insert into public.saved_files (
      id,
      title,
      category,
      kind,
      storage_path,
      mime,
      size_bytes,
      file_name
    )
    values (
      'f7910000-0000-4000-8000-000000000401',
      'Catálogo',
      'catalog',
      'file',
      'f7910000-0000-4000-8000-000000000401.pdf',
      'application/pdf',
      120,
      'catalogo-original.pdf'
    )
  $$,
  'a manager can insert a file'
);
select lives_ok(
  $$
    insert into public.saved_files (
      id,
      title,
      category,
      kind,
      location
    )
    values (
      'f7910000-0000-4000-8000-000000000402',
      'Loja',
      'location',
      'location',
      '{"latitude":-23.55,"longitude":-46.63,"name":"Loja","address":"Centro"}'
    )
  $$,
  'a manager can insert a location'
);
select lives_ok(
  $$
    insert into public.saved_files (
      id,
      title,
      category,
      kind,
      storage_path,
      mime,
      size_bytes
    )
    values (
      'f7910000-0000-4000-8000-000000000403',
      'Excluir',
      'other',
      'file',
      'f7910000-0000-4000-8000-000000000403.pdf',
      'application/pdf',
      100
    )
  $$,
  'a manager can create a file to delete'
);
select lives_ok(
  $$
    insert into storage.objects (bucket_id, name)
    values ('files', 'f7910000-0000-4000-8000-000000000401.pdf')
  $$,
  'a manager can insert a files object'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7910000-0000-4000-8000-000000000002',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (select count(*)::integer from public.saved_files),
  3,
  'profiles without inventory.edit can select saved files'
);
select throws_ok(
  $$
    insert into public.saved_files (
      title,
      category,
      kind,
      storage_path,
      mime,
      size_bytes
    )
    values (
      'Vendedor',
      'other',
      'file',
      'seller.pdf',
      'application/pdf',
      100
    )
  $$,
  '42501',
  'new row violates row-level security policy for table "saved_files"',
  'profiles without inventory.edit cannot insert saved files'
);
update public.saved_files
set title = 'Alterado pelo vendedor'
where id = 'f7910000-0000-4000-8000-000000000401';
select is(
  (
    select title
    from public.saved_files
    where id = 'f7910000-0000-4000-8000-000000000401'
  ),
  'Catálogo',
  'profiles without inventory.edit cannot update saved files'
);
delete from public.saved_files
where id = 'f7910000-0000-4000-8000-000000000401';
select is(
  (select count(*)::integer from public.saved_files),
  3,
  'profiles without inventory.edit cannot delete saved files'
);
select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'files'
  ),
  1,
  'profiles without inventory.edit can select files objects'
);
select throws_ok(
  $$
    insert into storage.objects (bucket_id, name)
    values ('files', 'seller.pdf')
  $$,
  '42501',
  'new row violates row-level security policy for table "objects"',
  'profiles without inventory.edit cannot insert files objects'
);
update storage.objects
set metadata = '{"edited_by":"seller"}'::jsonb
where bucket_id = 'files'
  and name = 'f7910000-0000-4000-8000-000000000401.pdf';
select is(
  (
    select metadata
    from storage.objects
    where bucket_id = 'files'
      and name = 'f7910000-0000-4000-8000-000000000401.pdf'
  ),
  null::jsonb,
  'profiles without inventory.edit cannot update files objects'
);
select ok(
  not public.has_permission('inventory.edit')
  and exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'files_objects_delete_authorized'
      and qual like '%inventory.edit%'
  ),
  'the files delete policy excludes profiles without inventory.edit'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7910000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    update public.saved_files
    set title = 'Catálogo atualizado'
    where id = 'f7910000-0000-4000-8000-000000000401'
  $$,
  'a manager can update saved files'
);
select is(
  (
    select title
    from public.saved_files
    where id = 'f7910000-0000-4000-8000-000000000401'
  ),
  'Catálogo atualizado',
  'manager updates are persisted'
);
select lives_ok(
  $$
    delete from public.saved_files
    where id = 'f7910000-0000-4000-8000-000000000403'
  $$,
  'a manager can delete saved files'
);
select is(
  (
    select count(*)::integer
    from public.saved_files
    where id = 'f7910000-0000-4000-8000-000000000403'
  ),
  0,
  'manager deletion is persisted'
);
select lives_ok(
  $$
    update storage.objects
    set metadata = '{"edited_by":"manager"}'::jsonb
    where bucket_id = 'files'
      and name = 'f7910000-0000-4000-8000-000000000401.pdf'
  $$,
  'a manager can update files objects'
);
select ok(
  public.has_permission('inventory.edit')
  and exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'files_objects_delete_authorized'
      and qual like '%inventory.edit%'
  ),
  'the files delete policy allows managers'
);
select is(
  (
    select count(*)::integer
    from storage.objects
    where bucket_id = 'files'
  ),
  1,
  'Storage API owns storage object deletion'
);

select throws_ok(
  $$
    insert into public.saved_files (title, category, kind)
    values ('Arquivo sem objeto', 'catalog', 'file')
  $$,
  '23514',
  'new row for relation "saved_files" violates check constraint "saved_files_kind_fields"',
  'file rows require a path, MIME type, size, and no location'
);
select throws_ok(
  $$
    insert into public.saved_files (title, category, kind, location)
    values (
      'Localização com categoria errada',
      'other',
      'location',
      '{"latitude":-23.55,"longitude":-46.63}'
    )
  $$,
  '23514',
  'new row for relation "saved_files" violates check constraint "saved_files_kind_fields"',
  'location rows require the location category'
);
select throws_ok(
  $$
    insert into public.saved_files (title, category, kind, location)
    values (
      'Coordenada inválida',
      'location',
      'location',
      '{"latitude":91,"longitude":-46.63}'
    )
  $$,
  '23514',
  'new row for relation "saved_files" violates check constraint "saved_files_location_coordinates"',
  'location coordinates are restricted to valid ranges'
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
      saved_file_id
    )
    values (
      'f7910000-0000-4000-8000-000000000201',
      'f7910000-0000-4000-8000-000000000501',
      'out',
      'user',
      'f7910000-0000-4000-8000-000000000001',
      'queued',
      'f7910000-0000-4000-8000-000000000401'
    )
  $$,
  'a manager can queue a saved file'
);
select ok(
  (
    select message.type = 'document'
      and message.media_mime = 'application/pdf'
      and message.media_size = 120
      and message.media_file_name = 'catalogo-original.pdf'
      and message.media_status = 'ready'
    from public.messages as message
    where message.client_id = 'f7910000-0000-4000-8000-000000000501'
  ),
  'file metadata is copied onto the outbound message'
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
      saved_file_id
    )
    values (
      'f7910000-0000-4000-8000-000000000201',
      'f7910000-0000-4000-8000-000000000502',
      'out',
      'user',
      'f7910000-0000-4000-8000-000000000001',
      'queued',
      'f7910000-0000-4000-8000-000000000402'
    )
  $$,
  'a manager can queue a saved location'
);
select ok(
  (
    select message.type = 'location'
      and message.location = '{"latitude":-23.55,"longitude":-46.63,"name":"Loja","address":"Centro"}'::jsonb
      and message.media_status = 'none'
    from public.messages as message
    where message.client_id = 'f7910000-0000-4000-8000-000000000502'
  ),
  'location data is copied onto the outbound message'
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
      saved_file_id,
      media_path
    )
    values (
      'f7910000-0000-4000-8000-000000000201',
      'f7910000-0000-4000-8000-000000000503',
      'out',
      'user',
      'f7910000-0000-4000-8000-000000000001',
      'queued',
      'f7910000-0000-4000-8000-000000000401',
      'f7910000-0000-4000-8000-000000000201/other.pdf'
    )
  $$,
  '42501',
  'Saved files must be outbound and cannot include another media source',
  'saved files cannot be combined with a chat media path'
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
      saved_file_id,
      source_media_id
    )
    values (
      'f7910000-0000-4000-8000-000000000201',
      'f7910000-0000-4000-8000-000000000504',
      'out',
      'user',
      'f7910000-0000-4000-8000-000000000001',
      'queued',
      'f7910000-0000-4000-8000-000000000401',
      'f7910000-0000-4000-8000-000000000302'
    )
  $$,
  '42501',
  'Saved files must be outbound and cannot include another media source',
  'saved files cannot be combined with inventory media'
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
      saved_file_id
    )
    values (
      'f7910000-0000-4000-8000-000000000201',
      'f7910000-0000-4000-8000-000000000505',
      'out',
      'user',
      'f7910000-0000-4000-8000-000000000001',
      'queued',
      'f7910000-0000-4000-8000-000000000999'
    )
  $$,
  '23503',
  'Saved file does not exist',
  'messages cannot reference an unknown saved file'
);

reset role;

with month_bounds as (
  select (
    pg_catalog.date_trunc(
      'month',
      pg_catalog.now() at time zone 'America/Sao_Paulo'
    ) at time zone 'America/Sao_Paulo'
  ) as month_start
),
send_rows(status, created_at) as (
  select 'sent'::public.message_status, month_start + interval '1 day'
  from month_bounds
  union all
  select 'delivered'::public.message_status, month_start + interval '2 days'
  from month_bounds
  union all
  select 'read'::public.message_status, month_start + interval '3 days'
  from month_bounds
  union all
  select 'queued'::public.message_status, month_start + interval '4 days'
  from month_bounds
  union all
  select 'failed'::public.message_status, month_start + interval '5 days'
  from month_bounds
  union all
  select 'sent'::public.message_status, month_start - interval '1 second'
  from month_bounds
)
insert into public.messages (
  conversation_id,
  direction,
  sender_kind,
  status,
  type,
  saved_file_id,
  created_at
)
select
  'f7910000-0000-4000-8000-000000000201',
  'out',
  'user',
  send_rows.status,
  'text',
  'f7910000-0000-4000-8000-000000000401',
  send_rows.created_at
from send_rows;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7910000-0000-4000-8000-000000000002',
    'role',
    'authenticated'
  )::text,
  true
);
select is(
  (
    select sends
    from public.saved_file_send_counts()
    where saved_file_send_counts.saved_file_id =
      'f7910000-0000-4000-8000-000000000401'
  ),
  3::bigint,
  'send counts include only sent statuses from the Sao Paulo month'
);

reset role;
select * from finish();
rollback;
