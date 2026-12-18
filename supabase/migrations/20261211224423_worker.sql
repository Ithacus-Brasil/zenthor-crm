create table public.worker_heartbeats (
  worker_id text primary key,
  app_env text not null,
  started_at timestamptz not null default pg_catalog.now(),
  last_beat_at timestamptz not null default pg_catalog.now(),
  has_lock boolean not null default false,
  queue_depth integer not null default 0,
  loop_lag_ms integer not null default 0,
  channel_status text,
  details jsonb not null default '{}'::jsonb
);

create or replace function public.claim_jobs(
  p_worker text,
  p_types text[],
  p_limit integer
)
returns setof public.jobs
language sql
security definer
set search_path = ''
as $$
  update public.jobs as job
  set
    status = 'running'::public.job_status,
    locked_at = pg_catalog.now(),
    locked_by = p_worker,
    attempts = job.attempts + 1
  where job.id in (
    select candidate.id
    from public.jobs as candidate
    where candidate.status = 'pending'::public.job_status
      and candidate.run_at <= pg_catalog.now()
      and candidate.type = any(p_types)
    order by candidate.run_at, candidate.created_at
    limit p_limit
    for update skip locked
  )
  returning job.*;
$$;

create or replace function public.complete_job(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.jobs
  set
    status = 'done'::public.job_status,
    locked_at = null,
    locked_by = null
  where id = p_id;
$$;

create or replace function public.fail_job(
  p_id uuid,
  p_error text,
  p_retry_delay interval
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.jobs as job
  set
    status = case
      when job.attempts >= job.max_attempts
        then 'failed'::public.job_status
      else 'pending'::public.job_status
    end,
    run_at = case
      when job.attempts >= job.max_attempts
        then job.run_at
      else pg_catalog.now() + p_retry_delay
    end,
    last_error = p_error,
    locked_at = null,
    locked_by = null
  where job.id = p_id;
$$;

create or replace function public.requeue_stale_jobs(p_cutoff timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  requeued_count integer;
begin
  update public.jobs
  set
    status = 'pending'::public.job_status,
    locked_at = null,
    locked_by = null
  where status = 'running'::public.job_status
    and locked_at < p_cutoff;

  get diagnostics requeued_count = row_count;
  return requeued_count;
end;
$$;

create or replace function public.requeue_worker_jobs(p_worker text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  requeued_count integer;
begin
  update public.jobs
  set
    status = 'pending'::public.job_status,
    locked_at = null,
    locked_by = null
  where status = 'running'::public.job_status
    and locked_by = p_worker;

  get diagnostics requeued_count = row_count;
  return requeued_count;
end;
$$;

create or replace function public.release_job(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.jobs
  set
    status = 'pending'::public.job_status,
    attempts = case when attempts > 0 then attempts - 1 else 0 end,
    locked_at = null,
    locked_by = null
  where id = p_id
    and status = 'running'::public.job_status;
$$;

create or replace function public.enqueue_job(
  p_type text,
  p_payload jsonb,
  p_run_at timestamptz default pg_catalog.now(),
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_id uuid;
begin
  insert into public.jobs (type, payload, run_at, idempotency_key)
  values (p_type, p_payload, p_run_at, p_idempotency_key)
  on conflict (idempotency_key) do nothing
  returning id into inserted_id;

  if inserted_id is not null then
    return inserted_id;
  end if;

  select id
  into inserted_id
  from public.jobs
  where idempotency_key = p_idempotency_key;

  return inserted_id;
end;
$$;

create or replace function public.notify_pending_job()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status = 'pending'::public.job_status then
    perform pg_catalog.pg_notify('jobs', new.type);
  end if;

  return new;
end;
$$;

create trigger jobs_notify_pending
after insert or update of status on public.jobs
for each row
execute function public.notify_pending_job();

alter table public.worker_heartbeats enable row level security;

revoke all on table public.worker_heartbeats
from public, anon, authenticated;
grant select on table public.worker_heartbeats to authenticated;
grant all on table public.worker_heartbeats to service_role;

create policy worker_heartbeats_select_authorized
on public.worker_heartbeats
for select
to authenticated
using (public.has_permission('whatsapp.manage'));

revoke all on function public.claim_jobs(text, text[], integer)
from public, anon, authenticated;
revoke all on function public.complete_job(uuid)
from public, anon, authenticated;
revoke all on function public.fail_job(uuid, text, interval)
from public, anon, authenticated;
revoke all on function public.requeue_stale_jobs(timestamptz)
from public, anon, authenticated;
revoke all on function public.requeue_worker_jobs(text)
from public, anon, authenticated;
revoke all on function public.release_job(uuid)
from public, anon, authenticated;
revoke all on function public.enqueue_job(text, jsonb, timestamptz, text)
from public, anon, authenticated;
revoke all on function public.notify_pending_job()
from public, anon, authenticated;

grant execute on function public.claim_jobs(text, text[], integer)
to service_role;
grant execute on function public.complete_job(uuid)
to service_role;
grant execute on function public.fail_job(uuid, text, interval)
to service_role;
grant execute on function public.requeue_stale_jobs(timestamptz)
to service_role;
grant execute on function public.requeue_worker_jobs(text)
to service_role;
grant execute on function public.release_job(uuid)
to service_role;
grant execute on function public.enqueue_job(text, jsonb, timestamptz, text)
to service_role;
grant execute on function public.notify_pending_job()
to service_role;
