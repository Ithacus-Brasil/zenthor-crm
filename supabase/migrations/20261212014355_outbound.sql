create or replace function public.claim_outbound_messages(
  p_channel_id uuid,
  p_limit integer
)
returns setof public.messages
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with candidates as (
    select message.id
    from public.messages as message
    where message.channel_id = p_channel_id
      and message.direction = 'out'
      and message.status = 'queued'
      and (
        message.next_attempt_at is null
        or message.next_attempt_at <= pg_catalog.now()
      )
      and not exists (
        select 1
        from public.messages as earlier
        where earlier.conversation_id = message.conversation_id
          and earlier.direction = 'out'
          and earlier.status in ('queued', 'sending')
          and (earlier.created_at, earlier.id) < (message.created_at, message.id)
      )
    order by message.created_at, message.id
    limit case when p_limit > 0 then p_limit else 0 end
    for update of message skip locked
  )
  update public.messages as message
  set
    status = 'sending',
    attempts = message.attempts + 1,
    provider_message_id = coalesce(
      message.provider_message_id,
      '3EB0' || pg_catalog.upper(
        pg_catalog.left(
          pg_catalog.encode(
            extensions.digest(message.id::text, 'sha256'),
            'hex'
          ),
          20
        )
      )
    ),
    error = null,
    next_attempt_at = null,
    updated_at = pg_catalog.now()
  from candidates
  where message.id = candidates.id
  returning message.*;
end;
$$;

create or replace function public.requeue_stale_sending(
  p_channel_id uuid,
  p_older_than interval default interval '2 minutes'
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  requeued_count integer;
begin
  update public.messages as message
  set
    status = 'queued',
    updated_at = pg_catalog.now()
  where message.channel_id = p_channel_id
    and message.direction = 'out'
    and message.status = 'sending'
    and message.updated_at < pg_catalog.now() - p_older_than;

  get diagnostics requeued_count = row_count;
  return requeued_count;
end;
$$;

create or replace function public.complete_outbound(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages as message
  set
    status = 'sent',
    error = null,
    next_attempt_at = null,
    updated_at = pg_catalog.now()
  where message.id = p_id
    and message.direction = 'out'
    and message.status = 'sending';
end;
$$;

create or replace function public.fail_outbound(
  p_id uuid,
  p_error text,
  p_retry_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages as message
  set
    status = case
      when p_retry_at is null then 'failed'::public.message_status
      else 'queued'::public.message_status
    end,
    error = p_error,
    next_attempt_at = p_retry_at,
    updated_at = pg_catalog.now()
  where message.id = p_id
    and message.direction = 'out'
    and message.status = 'sending';
end;
$$;

create or replace function public.fail_outbound_ack(
  p_channel_id uuid,
  p_provider_message_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.messages as message
  set
    status = 'failed',
    error = 'provider_rejected',
    next_attempt_at = null,
    updated_at = pg_catalog.now()
  where message.channel_id = p_channel_id
    and message.provider_message_id = p_provider_message_id
    and message.direction = 'out'
    and message.status in ('sending', 'sent');
end;
$$;

revoke all on function public.claim_outbound_messages(uuid, integer)
from public, anon, authenticated;
grant execute on function public.claim_outbound_messages(uuid, integer)
to service_role;

revoke all on function public.requeue_stale_sending(uuid, interval)
from public, anon, authenticated;
grant execute on function public.requeue_stale_sending(uuid, interval)
to service_role;

revoke all on function public.complete_outbound(uuid)
from public, anon, authenticated;
grant execute on function public.complete_outbound(uuid)
to service_role;

revoke all on function public.fail_outbound(uuid, text, timestamptz)
from public, anon, authenticated;
grant execute on function public.fail_outbound(uuid, text, timestamptz)
to service_role;

revoke all on function public.fail_outbound_ack(uuid, text)
from public, anon, authenticated;
grant execute on function public.fail_outbound_ack(uuid, text)
to service_role;
