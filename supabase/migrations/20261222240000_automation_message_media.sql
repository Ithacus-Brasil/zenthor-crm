create table public.automation_message_media (
  id uuid primary key default gen_random_uuid(),
  code public.automation_code not null
    references public.automation_messages (code) on delete cascade,
  position smallint not null check (position between 0 and 4),
  source_media_id uuid
    references public.product_media (id) on delete cascade,
  saved_file_id uuid
    references public.saved_files (id) on delete cascade,
  created_by uuid default auth.uid()
    references public.profiles (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  constraint automation_message_media_one_source
    check (num_nonnulls(source_media_id, saved_file_id) = 1),
  constraint automation_message_media_code_position_key unique (code, position)
);

create or replace function public.validate_automation_message_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  source_kind public.media_kind;
  saved_kind public.saved_file_kind;
  saved_mime text;
begin
  if new.code is null or new.code = 'M6'::public.automation_code then
    raise exception using
      errcode = '22023',
      message = 'invalid_automation_image';
  end if;

  if new.source_media_id is not null then
    select media.kind
    into source_kind
    from public.product_media as media
    where media.id = new.source_media_id;

    if not found or source_kind is distinct from 'image'::public.media_kind then
      raise exception using
        errcode = '22023',
        message = 'invalid_automation_image';
    end if;
  else
    select file.kind, file.mime
    into saved_kind, saved_mime
    from public.saved_files as file
    where file.id = new.saved_file_id;

    if not found
      or saved_kind is distinct from 'file'::public.saved_file_kind
      or saved_mime is null
      or saved_mime not like 'image/%'
    then
      raise exception using
        errcode = '22023',
        message = 'invalid_automation_image';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.validate_automation_message_media()
from public, anon, authenticated;

create trigger automation_message_media_validate
before insert or update on public.automation_message_media
for each row
execute function public.validate_automation_message_media();

create trigger automation_message_media_audit
after insert or update or delete on public.automation_message_media
for each row
execute function public.audit_row_change();

alter table public.automation_message_media enable row level security;

revoke all on public.automation_message_media
from public, anon, authenticated;
grant select on public.automation_message_media to authenticated;
grant all on public.automation_message_media to service_role;

create policy automation_message_media_select_active_staff
on public.automation_message_media
for select
to authenticated
using (public.current_role_key() is not null);

create or replace function public.set_automation_message_media(
  p_code public.automation_code,
  p_items jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  item_count integer;
  item_id uuid;
  item_id_text text;
  item_key_count integer;
  source_media_ids uuid[] := array[]::uuid[];
  saved_file_ids uuid[] := array[]::uuid[];
begin
  if not public.has_permission('templates.edit') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to edit automation messages';
  end if;

  if p_code is null
    or p_code not in (
      'M5'::public.automation_code,
      'M7'::public.automation_code,
      'M8'::public.automation_code,
      'M9'::public.automation_code,
      'M10'::public.automation_code,
      'M11'::public.automation_code
    )
  then
    raise exception using
      errcode = '22023',
      message = 'invalid_automation_image';
  end if;

  if p_items is null or pg_catalog.jsonb_typeof(p_items) <> 'array' then
    raise exception using
      errcode = '22023',
      message = 'invalid_automation_image';
  end if;

  item_count := pg_catalog.jsonb_array_length(p_items);
  if item_count > 5 then
    raise exception using
      errcode = '22023',
      message = 'too_many_automation_images';
  end if;

  for item in
    select element.value, element.ordinality
    from pg_catalog.jsonb_array_elements(p_items) with ordinality
      as element(value, ordinality)
    order by element.ordinality
  loop
    if pg_catalog.jsonb_typeof(item.value) <> 'object' then
      raise exception using
        errcode = '22023',
        message = 'invalid_automation_image';
    end if;

    select count(*)::integer
    into item_key_count
    from pg_catalog.jsonb_object_keys(item.value);
    if item_key_count <> 1 then
      raise exception using
        errcode = '22023',
        message = 'invalid_automation_image';
    end if;

    if item.value ? 'source_media_id' then
      if pg_catalog.jsonb_typeof(item.value -> 'source_media_id')
        is distinct from 'string'
      then
        raise exception using
          errcode = '22023',
          message = 'invalid_automation_image';
      end if;

      item_id_text := item.value ->> 'source_media_id';
      if item_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then
        raise exception using
          errcode = '22023',
          message = 'invalid_automation_image';
      end if;
      item_id := item_id_text::uuid;
      if item_id = any(source_media_ids) then
        raise exception using
          errcode = '22023',
          message = 'duplicate_automation_image';
      end if;
      source_media_ids := pg_catalog.array_append(source_media_ids, item_id);
    elsif item.value ? 'saved_file_id' then
      if pg_catalog.jsonb_typeof(item.value -> 'saved_file_id')
        is distinct from 'string'
      then
        raise exception using
          errcode = '22023',
          message = 'invalid_automation_image';
      end if;

      item_id_text := item.value ->> 'saved_file_id';
      if item_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then
        raise exception using
          errcode = '22023',
          message = 'invalid_automation_image';
      end if;
      item_id := item_id_text::uuid;
      if item_id = any(saved_file_ids) then
        raise exception using
          errcode = '22023',
          message = 'duplicate_automation_image';
      end if;
      saved_file_ids := pg_catalog.array_append(saved_file_ids, item_id);
    else
      raise exception using
        errcode = '22023',
        message = 'invalid_automation_image';
    end if;
  end loop;

  delete from public.automation_message_media
  where code = p_code;

  for item in
    select element.value, element.ordinality
    from pg_catalog.jsonb_array_elements(p_items) with ordinality
      as element(value, ordinality)
    order by element.ordinality
  loop
    insert into public.automation_message_media (
      code,
      position,
      source_media_id,
      saved_file_id
    )
    values (
      p_code,
      (item.ordinality - 1)::smallint,
      case
        when item.value ? 'source_media_id'
          then (item.value ->> 'source_media_id')::uuid
        else null
      end,
      case
        when item.value ? 'saved_file_id'
          then (item.value ->> 'saved_file_id')::uuid
        else null
      end
    );
  end loop;
end;
$$;

revoke all on function public.set_automation_message_media(
  public.automation_code,
  jsonb
) from public, anon, authenticated;

grant execute on function public.set_automation_message_media(
  public.automation_code,
  jsonb
) to authenticated;
