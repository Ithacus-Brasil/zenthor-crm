create extension if not exists pg_cron;

alter type public.notification_type add value if not exists 'worker_down';

create table public.system_alerts (
  kind text primary key
    constraint system_alerts_kind_valid
    check (kind in ('whatsapp_down', 'worker_down')),
  active_since timestamptz,
  notified_at timestamptz,
  resolved_at timestamptz,
  updated_at timestamptz not null default pg_catalog.now()
);

insert into public.system_alerts (kind)
values ('whatsapp_down'), ('worker_down')
on conflict (kind) do nothing;

alter table public.system_alerts enable row level security;

revoke all on public.system_alerts from public, anon, authenticated;
grant select on public.system_alerts to authenticated;

create policy system_alerts_select_manage
on public.system_alerts
for select
to authenticated
using (public.has_permission('whatsapp.manage'));

alter table public.channels
add column disconnected_since timestamptz;

create or replace function public.set_channel_disconnected_since()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'connected'::public.channel_status then
    new.disconnected_since := null;
  elsif old.status = 'connected'::public.channel_status
    and new.status is distinct from old.status
  then
    new.disconnected_since := pg_catalog.now();
  end if;

  return new;
end;
$$;

create trigger channels_set_disconnected_since
before update on public.channels
for each row
execute function public.set_channel_disconnected_since();

create or replace function public.monitor_system_health(
  p_now timestamptz default pg_catalog.now()
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel_found boolean;
  v_channel_last_connected_at timestamptz;
  v_channel_status public.channel_status;
  v_channel_disconnected_since timestamptz;
  v_whatsapp_down boolean := false;
  v_heartbeat_count bigint;
  v_last_worker_beat timestamptz;
  v_worker_down boolean := false;
  v_alert_kind text;
  v_active_since timestamptz;
  v_condition boolean;
  v_outage_since timestamptz;
  v_title text;
  v_body text;
  v_link text;
  v_recovery_title text;
  v_recovery_body text;
  v_timezone text;
begin
  select
    channel.last_connected_at,
    channel.status,
    channel.disconnected_since
  into
    v_channel_last_connected_at,
    v_channel_status,
    v_channel_disconnected_since
  from public.channels as channel
  order by channel.created_at
  limit 1;

  v_channel_found := found;
  v_whatsapp_down := coalesce(v_channel_found
    and v_channel_last_connected_at is not null
    and v_channel_status <> 'connected'::public.channel_status
    and v_channel_disconnected_since <= p_now - interval '5 minutes',
    false
  );

  select
    count(*),
    max(heartbeat.last_beat_at)
  into v_heartbeat_count, v_last_worker_beat
  from public.worker_heartbeats as heartbeat;

  v_worker_down := coalesce(v_heartbeat_count > 0
    and v_last_worker_beat is not null
    and v_last_worker_beat <= p_now - interval '5 minutes',
    false
  );

  select coalesce(settings.timezone, 'America/Sao_Paulo')
  into v_timezone
  from public.store_settings as settings
  where settings.id = 1;

  v_timezone := coalesce(v_timezone, 'America/Sao_Paulo');

  for v_alert_kind in
    select alert.kind
    from public.system_alerts as alert
    order by alert.kind
  loop
    select alert.active_since
    into v_active_since
    from public.system_alerts as alert
    where alert.kind = v_alert_kind
    for update;

    if v_alert_kind = 'whatsapp_down' then
      v_condition := v_whatsapp_down;
      v_outage_since := v_channel_disconnected_since;
      v_title := 'WhatsApp desconectado há mais de 5 minutos';
      v_body := 'Mensagens não estão sendo recebidas. Reconecte em Ajustes › WhatsApp.';
      v_link := '/ajustes/whatsapp';
      v_recovery_title := 'WhatsApp reconectado';
      v_recovery_body := 'O WhatsApp voltou a se conectar.';
    else
      v_condition := v_worker_down;
      v_outage_since := v_last_worker_beat;
      v_title := 'Servidor de mensagens parado';
      v_body := 'Sem sinal do servidor desde '
        || pg_catalog.to_char(
          v_outage_since at time zone v_timezone,
          'HH24:MI'
        )
        || ' (horário da loja).';
      v_link := '/ajustes/sistema';
      v_recovery_title := 'Servidor de mensagens voltou';
      v_recovery_body := 'O servidor de mensagens voltou a enviar sinal.';
    end if;

    if v_condition and v_active_since is null then
      update public.system_alerts
      set
        active_since = v_outage_since,
        notified_at = p_now,
        resolved_at = null,
        updated_at = p_now
      where kind = v_alert_kind;

      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link
      )
      select
        profile.id,
        v_alert_kind::public.notification_type,
        v_title,
        v_body,
        v_link
      from public.profiles as profile
      where profile.role_key = 'admin'
        and profile.active;
    elsif not v_condition
      and v_active_since is not null
      and (
        v_alert_kind <> 'whatsapp_down'
        or not v_channel_found
        or v_channel_status = 'connected'::public.channel_status
      )
    then
      update public.system_alerts
      set
        active_since = null,
        resolved_at = p_now,
        updated_at = p_now
      where kind = v_alert_kind;

      insert into public.notifications (
        user_id,
        type,
        title,
        body,
        link
      )
      select
        profile.id,
        v_alert_kind::public.notification_type,
        v_recovery_title,
        v_recovery_body,
        '/ajustes/sistema'
      from public.profiles as profile
      where profile.role_key = 'admin'
        and profile.active;
    end if;
  end loop;
end;
$$;

revoke all on function public.monitor_system_health(timestamptz)
from public, anon, authenticated;

do $$
declare
  v_job_id bigint;
begin
  for v_job_id in
    select job.jobid
    from cron.job as job
    where job.jobname = 'zenthor-system-monitor'
  loop
    perform cron.unschedule(v_job_id);
  end loop;

  perform cron.schedule(
    'zenthor-system-monitor',
    '* * * * *',
    'select public.monitor_system_health()'
  );
end;
$$;

create or replace function public.system_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.now();
begin
  if not public.has_permission('whatsapp.manage') then
    raise exception using
      errcode = '42501',
      message = 'Permission denied';
  end if;

  return jsonb_build_object(
    'now', v_now,
    'workers', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'worker_id', worker.worker_id,
            'app_env', worker.app_env,
            'started_at', worker.started_at,
            'last_beat_at', worker.last_beat_at,
            'has_lock', worker.has_lock,
            'queue_depth', worker.queue_depth,
            'loop_lag_ms', worker.loop_lag_ms,
            'channel_status', worker.channel_status
          )
          order by worker.has_lock desc, worker.last_beat_at desc
        )
        from (
          select
            heartbeat.worker_id,
            heartbeat.app_env,
            heartbeat.started_at,
            heartbeat.last_beat_at,
            heartbeat.has_lock,
            heartbeat.queue_depth,
            heartbeat.loop_lag_ms,
            heartbeat.channel_status
          from public.worker_heartbeats as heartbeat
          where heartbeat.last_beat_at >= v_now - interval '24 hours'
          order by heartbeat.has_lock desc, heartbeat.last_beat_at desc
          limit 10
        ) as worker
      ),
      '[]'::jsonb
    ),
    'channel', coalesce(
      (
        select pg_catalog.jsonb_build_object(
          'label', channel.label,
          'phone_e164', channel.phone_e164,
          'status', channel.status,
          'last_connected_at', channel.last_connected_at,
          'disconnected_since', channel.disconnected_since,
          'last_error', channel.last_error
        )
        from public.channels as channel
        order by channel.created_at
        limit 1
      ),
      pg_catalog.jsonb_build_object(
        'label', null,
        'phone_e164', null,
        'status', null,
        'last_connected_at', null,
        'disconnected_since', null,
        'last_error', null
      )
    ),
    'jobs', jsonb_build_object(
      'pending', (
        select count(*)::integer
        from public.jobs as job
        where job.status = 'pending'::public.job_status
      ),
      'due', (
        select count(*)::integer
        from public.jobs as job
        where job.status = 'pending'::public.job_status
          and job.run_at <= v_now
      ),
      'running', (
        select count(*)::integer
        from public.jobs as job
        where job.status = 'running'::public.job_status
      ),
      'failed_24h', (
        select count(*)::integer
        from public.jobs as job
        where job.status = 'failed'::public.job_status
          and job.updated_at >= v_now - interval '24 hours'
      ),
      'recent_failures', coalesce(
        (
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'type', failure.type,
              'last_error', case
                when failure.last_error is null then null
                else pg_catalog.left(failure.last_error, 300)
              end,
              'attempts', failure.attempts,
              'updated_at', failure.updated_at
            )
            order by failure.updated_at desc
          )
          from (
            select
              job.type,
              job.last_error,
              job.attempts,
              job.updated_at
            from public.jobs as job
            where job.status = 'failed'::public.job_status
              and job.updated_at >= v_now - interval '24 hours'
            order by job.updated_at desc
            limit 10
          ) as failure
        ),
        '[]'::jsonb
      )
    ),
    'alerts', coalesce(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'kind', alert.kind,
            'active_since', alert.active_since,
            'notified_at', alert.notified_at,
            'resolved_at', alert.resolved_at
          )
          order by alert.kind
        )
        from public.system_alerts as alert
      ),
      '[]'::jsonb
    )
  );
end;
$$;

comment on function public.system_status() is
  'Security-definer status RPC; whatsapp.manage is checked before reading worker jobs.';

revoke all on function public.system_status() from public, anon;
grant execute on function public.system_status() to authenticated;
