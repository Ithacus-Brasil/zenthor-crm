create policy media_update_own_retryable
on storage.objects
for update
to authenticated
using (
  bucket_id = 'media'
  and owner_id = (select auth.uid())::text
  and case
    when (storage.foldername(name))[1]
      ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_see_conversation(
        ((storage.foldername(name))[1])::uuid
      )
    else false
  end
  and not exists (
    select 1
    from public.messages as message
    where message.media_path = name
      and (
        message.direction is distinct from 'out'
        or message.sender_kind is distinct from 'user'
        or message.status is distinct from 'failed'
      )
  )
)
with check (
  bucket_id = 'media'
  and owner_id = (select auth.uid())::text
  and case
    when (storage.foldername(name))[1]
      ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_see_conversation(
        ((storage.foldername(name))[1])::uuid
      )
    else false
  end
  and not exists (
    select 1
    from public.messages as message
    where message.media_path = name
      and (
        message.direction is distinct from 'out'
        or message.sender_kind is distinct from 'user'
        or message.status is distinct from 'failed'
      )
  )
);
