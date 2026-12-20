alter table public.channels
  add column account_type text
    constraint channels_account_type_valid
    check (account_type in ('business', 'personal')),
  add column history_sync_progress smallint
    constraint channels_history_sync_progress_valid
    check (history_sync_progress between 0 and 100),
  add column history_sync_started_at timestamptz,
  add column history_sync_completed_at timestamptz;

create table public.channel_connection_events (
  id bigint generated always as identity primary key,
  channel_id uuid not null
    references public.channels (id) on delete cascade,
  kind text not null
    constraint channel_connection_events_kind_valid
    check (kind in ('connected', 'reconnected', 'disconnected', 'logged_out')),
  created_at timestamptz not null default pg_catalog.now()
);

create index channel_connection_events_channel_created_at_idx
on public.channel_connection_events (channel_id, created_at desc);

alter table public.channel_connection_events enable row level security;

revoke all on public.channel_connection_events
from public, anon, authenticated;
grant select on public.channel_connection_events to authenticated;
grant all on public.channel_connection_events to service_role;

create policy channel_connection_events_select_manage
on public.channel_connection_events
for select
to authenticated
using (public.has_permission('whatsapp.manage'));

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select job.jobid
    from cron.job as job
    where job.jobname = 'zenthor-channel-connection-events-retention'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'zenthor-channel-connection-events-retention',
    '0 3 * * *',
    $command$
      delete from public.channel_connection_events as event
      where event.created_at < pg_catalog.now() - interval '30 days'
        and not (
          event.kind in ('connected', 'reconnected', 'logged_out')
          and event.id = (
            select latest.id
            from public.channel_connection_events as latest
            where latest.channel_id = event.channel_id
              and latest.kind in ('connected', 'reconnected', 'logged_out')
            order by latest.created_at desc, latest.id desc
            limit 1
          )
        )
    $command$
  );
end;
$$;
