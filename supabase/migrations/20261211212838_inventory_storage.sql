insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'inventory',
  'inventory',
  false,
  52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'video/mp4']
)
on conflict (id) do nothing;

create policy inventory_objects_select_authenticated
on storage.objects
for select
to authenticated
using (
  bucket_id = 'inventory'
  and public.current_role_key() is not null
);

create policy inventory_objects_insert_authorized
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'inventory'
  and public.has_permission('inventory.edit')
);

create policy inventory_objects_update_authorized
on storage.objects
for update
to authenticated
using (
  bucket_id = 'inventory'
  and public.has_permission('inventory.edit')
)
with check (
  bucket_id = 'inventory'
  and public.has_permission('inventory.edit')
);

create policy inventory_objects_delete_authorized
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'inventory'
  and public.has_permission('inventory.edit')
);
