create or replace function public.is_message_media_path_referenced(
  p_name text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.messages as message
    where message.media_path = p_name
  );
$$;

revoke all on function public.is_message_media_path_referenced(text)
from public, anon, authenticated;
grant execute on function public.is_message_media_path_referenced(text)
to authenticated;

create policy media_delete_own_unreferenced
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'media'
  and owner_id = (select auth.uid())::text
  and not public.is_message_media_path_referenced(name)
);
