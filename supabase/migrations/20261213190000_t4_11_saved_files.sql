create type public.saved_file_category as enum (
  'catalog',
  'spec_sheet',
  'video',
  'location',
  'other'
);

create type public.saved_file_kind as enum ('file', 'location');

create table public.saved_files (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  category public.saved_file_category not null,
  kind public.saved_file_kind not null,
  product_id uuid references public.products (id) on delete set null,
  storage_path text unique,
  mime text,
  size_bytes bigint,
  file_name text,
  location jsonb,
  ai_can_send boolean not null default false,
  created_by uuid default auth.uid()
    references public.profiles (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint saved_files_title_length
    check (pg_catalog.char_length(pg_catalog.btrim(title)) between 1 and 120),
  constraint saved_files_kind_fields
    check (
      (
        kind = 'file'
        and storage_path is not null
        and mime is not null
        and size_bytes is not null
        and location is null
      )
      or (
        kind = 'location'
        and location is not null
        and storage_path is null
        and category = 'location'
      )
    ),
  constraint saved_files_location_coordinates
    check (
      location is null
      or (
        pg_catalog.jsonb_typeof(location) = 'object'
        and case
          when pg_catalog.jsonb_typeof(location -> 'latitude') = 'number'
            and pg_catalog.jsonb_typeof(location -> 'longitude') = 'number'
          then
            (location ->> 'latitude')::numeric between -90 and 90
            and (location ->> 'longitude')::numeric between -180 and 180
          else false
        end
      )
    )
);

create trigger saved_files_set_updated_at
before update on public.saved_files
for each row
execute function public.set_updated_at();

alter table public.saved_files enable row level security;

revoke all on table public.saved_files from public, anon, authenticated;
grant select, insert, update, delete on table public.saved_files to authenticated;
grant all on table public.saved_files to service_role;

create policy saved_files_select_authenticated
on public.saved_files
for select
to authenticated
using (public.current_role_key() is not null);

create policy saved_files_insert_authorized
on public.saved_files
for insert
to authenticated
with check (public.has_permission('inventory.edit'));

create policy saved_files_update_authorized
on public.saved_files
for update
to authenticated
using (public.has_permission('inventory.edit'))
with check (public.has_permission('inventory.edit'));

create policy saved_files_delete_authorized
on public.saved_files
for delete
to authenticated
using (public.has_permission('inventory.edit'));

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'files',
  'files',
  false,
  52428800,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/3gpp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do nothing;

create policy files_objects_select_authenticated
on storage.objects
for select
to authenticated
using (
  bucket_id = 'files'
  and public.current_role_key() is not null
);

create policy files_objects_insert_authorized
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'files'
  and public.has_permission('inventory.edit')
);

create policy files_objects_update_authorized
on storage.objects
for update
to authenticated
using (
  bucket_id = 'files'
  and public.has_permission('inventory.edit')
)
with check (
  bucket_id = 'files'
  and public.has_permission('inventory.edit')
);

create policy files_objects_delete_authorized
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'files'
  and public.has_permission('inventory.edit')
);

alter table public.messages
add column saved_file_id uuid
references public.saved_files (id) on delete set null;

create index messages_saved_file_month_counts_idx
on public.messages (saved_file_id, created_at)
where saved_file_id is not null and status in ('sent', 'delivered', 'read');

grant insert (saved_file_id) on table public.messages to authenticated;

create or replace function public.prepare_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  conversation_channel_id uuid;
  source_media_mime text;
  source_media_kind public.media_kind;
  saved_file_kind public.saved_file_kind;
  saved_file_mime text;
  saved_file_size bigint;
  saved_file_name text;
  saved_file_location jsonb;
begin
  select conversation.channel_id
  into conversation_channel_id
  from public.conversations as conversation
  where conversation.id = new.conversation_id;

  if not found
    or (
      auth.uid() is not null
      and not public.can_see_conversation(new.conversation_id)
    )
  then
    raise exception using
      errcode = '23503',
      message = 'Conversation does not exist';
  end if;

  if new.saved_file_id is not null then
    if new.media_path is not null
      or new.source_media_id is not null
      or new.direction <> 'out'
    then
      raise exception using
        errcode = '42501',
        message = 'Saved files must be outbound and cannot include another media source';
    end if;

    select
      saved_file.kind,
      saved_file.mime,
      saved_file.size_bytes,
      saved_file.file_name,
      saved_file.location
    into
      saved_file_kind,
      saved_file_mime,
      saved_file_size,
      saved_file_name,
      saved_file_location
    from public.saved_files as saved_file
    where saved_file.id = new.saved_file_id;

    if not found then
      raise exception using
        errcode = '23503',
        message = 'Saved file does not exist';
    end if;

    if saved_file_kind = 'file' then
      new.media_mime := saved_file_mime;
      new.media_size := saved_file_size;
      new.media_file_name := saved_file_name;
      new.media_status := 'ready';
      new.type := case
        when saved_file_mime like 'video/%' then 'video'::public.message_type
        when saved_file_mime like 'image/%' then 'image'::public.message_type
        else 'document'::public.message_type
      end;
    else
      new.type := 'location';
      new.location := saved_file_location;
      new.media_status := 'none';
    end if;
  end if;

  if new.source_media_id is not null then
    if new.media_path is not null then
      raise exception using
        errcode = '42501',
        message = 'Gallery media cannot include a chat media path';
    end if;

    if new.direction <> 'out' then
      raise exception using
        errcode = '42501',
        message = 'Gallery media messages must be outbound';
    end if;

    select media.mime, media.kind
    into source_media_mime, source_media_kind
    from public.product_media as media
    where media.id = new.source_media_id;

    if not found then
      raise exception using
        errcode = '23503',
        message = 'Source media does not exist';
    end if;

    new.media_mime := source_media_mime;
    new.type := case
      when source_media_kind = 'video' then 'video'::public.message_type
      else 'image'::public.message_type
    end;
    new.media_status := 'ready';
  end if;

  if auth.uid() is not null and new.media_path is not null
    and pg_catalog.split_part(new.media_path, '/', 1)
      <> new.conversation_id::text
  then
    raise exception using
      errcode = '42501',
      message = 'Authenticated media paths must belong to their conversation';
  end if;

  if new.channel_id is not null
    and new.channel_id is distinct from conversation_channel_id
  then
    raise exception using
      errcode = '23514',
      message = 'Message channel must match conversation channel';
  end if;

  new.channel_id := conversation_channel_id;
  if new.direction = 'in' or new.imported then
    new.created_at := coalesce(
      new.wa_timestamp,
      new.created_at,
      pg_catalog.now()
    );
  else
    new.created_at := coalesce(new.created_at, pg_catalog.now());
  end if;
  new.updated_at := pg_catalog.now();

  return new;
end;
$$;

create or replace function public.saved_file_send_counts()
returns table(saved_file_id uuid, sends bigint)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.current_role_key() is null then
    raise exception using
      errcode = '42501',
      message = 'A role is required';
  end if;

  return query
  select message.saved_file_id, pg_catalog.count(*)::bigint
  from public.messages as message
  where message.saved_file_id is not null
    and message.status in ('sent', 'delivered', 'read')
    and message.created_at >= (
      pg_catalog.date_trunc(
        'month',
        pg_catalog.now() at time zone 'America/Sao_Paulo'
      ) at time zone 'America/Sao_Paulo'
    )
  group by message.saved_file_id;
end;
$$;

revoke all on function public.saved_file_send_counts()
from public, anon, authenticated;
grant execute on function public.saved_file_send_counts()
to authenticated;
