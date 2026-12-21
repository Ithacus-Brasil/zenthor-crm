create table public.product_seller_notes (
  product_id uuid primary key
    references public.products (id) on delete cascade,
  notes text not null check (
    pg_catalog.char_length(
      pg_catalog.btrim(notes, E' \t\r\n')
    ) between 1 and 1500
  ),
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now()
);

create trigger product_seller_notes_set_updated_at
before update on public.product_seller_notes
for each row
execute function public.set_updated_at();

alter table public.product_seller_notes enable row level security;

revoke all on public.product_seller_notes
from public, anon, authenticated;

grant select on public.product_seller_notes to authenticated;
grant all on public.product_seller_notes to service_role;

create policy product_seller_notes_select_active_staff
on public.product_seller_notes
for select
to authenticated
using (
  public.current_role_key() in ('seller', 'manager', 'admin')
);

create or replace function public.save_product_seller_notes(p_notes jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  note_value jsonb;
  note_product_id uuid;
  note_text text;
  staff_role text;
begin
  staff_role := public.current_role_key();
  if staff_role is null
    or staff_role not in ('seller', 'manager', 'admin')
  then
    raise exception using
      errcode = '42501',
      message = 'Permission denied to save product seller notes';
  end if;

  if pg_catalog.jsonb_typeof(p_notes) is distinct from 'array' then
    raise exception using
      errcode = '22023',
      message = 'Product seller notes must be an array';
  end if;

  for note_value in
    select item.value
    from pg_catalog.jsonb_array_elements(p_notes) as item(value)
  loop
    if pg_catalog.jsonb_typeof(note_value) is distinct from 'object'
      or (
        select pg_catalog.count(*)
        from pg_catalog.jsonb_object_keys(note_value)
      ) <> 2
      or not (note_value ?& array['product_id', 'notes'])
      or pg_catalog.jsonb_typeof(note_value -> 'product_id')
        is distinct from 'string'
      or pg_catalog.jsonb_typeof(note_value -> 'notes')
        is distinct from 'string'
    then
      raise exception using
        errcode = '22023',
        message = 'Invalid product seller note';
    end if;

    begin
      note_product_id := (note_value ->> 'product_id')::uuid;
    exception
      when invalid_text_representation then
        raise exception using
          errcode = '22023',
          message = 'Invalid product id';
    end;

    note_text := note_value ->> 'notes';

    if pg_catalog.char_length(note_text) > 1500 then
      raise exception using
        errcode = '22023',
        message = 'Product seller notes are limited to 1500 characters';
    end if;

    note_text := pg_catalog.btrim(note_text, E' \t\r\n');

    if not exists (
      select 1
      from public.products as product
      where product.id = note_product_id
    ) then
      raise exception using
        errcode = '22023',
        message = 'Unknown product';
    end if;

    if note_text = '' then
      delete from public.product_seller_notes
      where product_id = note_product_id;
    else
      insert into public.product_seller_notes (
        product_id,
        notes,
        updated_by
      )
      values (
        note_product_id,
        note_text,
        auth.uid()
      )
      on conflict (product_id) do update
      set notes = excluded.notes,
          updated_by = excluded.updated_by,
          updated_at = pg_catalog.now();
    end if;
  end loop;
end;
$$;

revoke all on function public.save_product_seller_notes(jsonb)
from public, anon;

grant execute on function public.save_product_seller_notes(jsonb)
to authenticated;
