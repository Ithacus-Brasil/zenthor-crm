insert into public.permissions (key, description)
values ('contacts.delete', 'Permanently delete contacts')
on conflict (key) do update
set description = excluded.description;

insert into public.role_permissions (role_key, permission_key)
values ('admin', 'contacts.delete')
on conflict do nothing;

create or replace function public.delete_contact(p_contact_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_record public.contacts%rowtype;
  conversation_ids uuid[] := array[]::uuid[];
  message_ids uuid[] := array[]::uuid[];
  media_paths text[] := array[]::text[];
  sale_ids text[] := array[]::text[];
begin
  if not public.has_permission('contacts.delete') then
    raise exception using
      errcode = '42501',
      message = 'Permanent contact deletion permission required';
  end if;

  select contact.*
  into contact_record
  from public.contacts as contact
  where contact.id = p_contact_id
  for update;

  if not found then
    raise exception using
      errcode = 'P0002',
      message = 'Contact not found';
  end if;

  select coalesce(
    pg_catalog.array_agg(conversation.id),
    array[]::uuid[]
  )
  into conversation_ids
  from public.conversations as conversation
  where conversation.contact_id = p_contact_id;

  select coalesce(
    pg_catalog.array_agg(distinct message.media_path order by message.media_path),
    array[]::text[]
  )
  into media_paths
  from public.messages as message
  where message.conversation_id = any(conversation_ids)
    and message.media_path is not null;

  select coalesce(
    pg_catalog.array_agg(message.id),
    array[]::uuid[]
  )
  into message_ids
  from public.messages as message
  where message.conversation_id = any(conversation_ids);

  select coalesce(
    pg_catalog.array_agg(sale.id::text),
    array[]::text[]
  )
  into sale_ids
  from public.sales as sale
  where sale.contact_id = p_contact_id;

  delete from public.jobs as job
  where job.status in (
      'pending'::public.job_status,
      'failed'::public.job_status,
      'done'::public.job_status
    )
    and (
      (
        job.type = 'ai.reply'
        and exists (
          select 1
          from pg_catalog.unnest(conversation_ids) as conversation_id
          where job.payload ->> 'conversationId' = conversation_id::text
        )
      )
      or (
        job.type = 'media.download'
        and exists (
          select 1
          from pg_catalog.unnest(message_ids) as message_id
          where job.payload ->> 'messageId' = message_id::text
        )
      )
      or (
        job.type = 'message.edit'
        and exists (
          select 1
          from pg_catalog.unnest(message_ids) as message_id
          where job.payload ->> 'message_id' = message_id::text
        )
      )
    );

  update public.jobs as job
  set status = 'failed'::public.job_status,
      attempts = job.max_attempts,
      last_error = 'contact deleted',
      payload = '{}'::jsonb,
      locked_at = null,
      locked_by = null,
      updated_at = pg_catalog.now()
  where job.status = 'running'::public.job_status
    and (
      (
        job.type = 'ai.reply'
        and exists (
          select 1
          from pg_catalog.unnest(conversation_ids) as conversation_id
          where job.payload ->> 'conversationId' = conversation_id::text
        )
      )
      or (
        job.type = 'media.download'
        and exists (
          select 1
          from pg_catalog.unnest(message_ids) as message_id
          where job.payload ->> 'messageId' = message_id::text
        )
      )
      or (
        job.type = 'message.edit'
        and exists (
          select 1
          from pg_catalog.unnest(message_ids) as message_id
          where job.payload ->> 'message_id' = message_id::text
        )
      )
    );

  update public.ai_usage_events
  set conversation_id = null,
      ai_turn_id = null
  where conversation_id = any(conversation_ids);

  delete from public.ai_turns
  where conversation_id = any(conversation_ids);

  update public.sales
  set reverted_at = pg_catalog.now()
  where contact_id = p_contact_id
    and not is_demo
    and reverted_at is null;

  delete from public.tasks
  where contact_id = p_contact_id;

  delete from public.sales
  where contact_id = p_contact_id;

  delete from public.audit_log
  where table_name = 'contacts'
    and record_id = p_contact_id::text;

  delete from public.audit_log
  where table_name = 'sales'
    and record_id = any(sale_ids);

  delete from public.contacts
  where id = p_contact_id;

  delete from public.audit_log
  where table_name = 'contacts'
    and record_id = p_contact_id::text;

  insert into public.audit_log (
    table_name,
    record_id,
    action,
    old,
    new,
    actor_id
  )
  values (
    'contacts',
    p_contact_id::text,
    'delete',
    null,
    null,
    auth.uid()
  );

  if pg_catalog.cardinality(media_paths) > 0 then
    perform public.enqueue_job(
      'media.purge',
      pg_catalog.jsonb_build_object(
        'bucket', 'media',
        'paths', pg_catalog.to_jsonb(media_paths)
      ),
      pg_catalog.now(),
      'media.purge:' || p_contact_id::text
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'deleted',
    true,
    'media',
    pg_catalog.cardinality(media_paths)
  );
end;
$$;

revoke all on function public.delete_contact(uuid)
from public, anon, authenticated;
grant execute on function public.delete_contact(uuid)
to authenticated;
