begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

create function pg_temp.sqlstate_is(p_sql text, p_expected text)
returns boolean
language plpgsql
as $$
declare
  actual_state text;
begin
  execute p_sql;
  return false;
exception
  when others then
    get stacked diagnostics actual_state = returned_sqlstate;
    return actual_state = p_expected;
end;
$$;

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-4000-8000-000000011101',
    't11-1-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"T11.1 Admin"}'
  ),
  (
    '00000000-0000-4000-8000-000000011102',
    't11-1-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T11.1 Manager"}'
  ),
  (
    '00000000-0000-4000-8000-000000011103',
    't11-1-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"T11.1 Seller"}'
  ),
  (
    '00000000-0000-4000-8000-000000011104',
    't11-1-inactive-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"T11.1 Inactive Admin"}'
  );

update public.profiles
set active = false
where id = '00000000-0000-4000-8000-000000011104';

update public.system_alerts
set
  active_since = null,
  notified_at = null,
  resolved_at = null;

delete from public.worker_heartbeats;

update public.channels
set
  status = 'disconnected',
  last_connected_at = null,
  disconnected_since = null
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

select public.monitor_system_health(
  pg_catalog.transaction_timestamp() + interval '10 minutes'
);

select is(
  (
    select active_since
    from public.system_alerts
    where kind = 'whatsapp_down'
  ),
  null::timestamptz,
  'a channel that has never connected does not alert'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'whatsapp_down'
      and title = 'WhatsApp desconectado há mais de 5 minutos'
      and created_at >= pg_catalog.transaction_timestamp()
  ),
  0,
  'a never-connected channel does not notify admins'
);

update public.channels
set
  last_connected_at = pg_catalog.transaction_timestamp() - interval '1 hour',
  disconnected_since = pg_catalog.transaction_timestamp() - interval '4 minutes'
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

select public.monitor_system_health(pg_catalog.transaction_timestamp());

select is(
  (
    select active_since
    from public.system_alerts
    where kind = 'whatsapp_down'
  ),
  null::timestamptz,
  'a four-minute disconnection does not alert'
);

update public.channels
set disconnected_since =
  pg_catalog.transaction_timestamp() - interval '6 minutes'
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

select public.monitor_system_health(pg_catalog.transaction_timestamp());

select is(
  (
    select active_since
    from public.system_alerts
    where kind = 'whatsapp_down'
  ),
  pg_catalog.transaction_timestamp() - interval '6 minutes',
  'a six-minute disconnection activates the WhatsApp alert'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'whatsapp_down'
      and title = 'WhatsApp desconectado há mais de 5 minutos'
      and body = 'Mensagens não estão sendo recebidas. Reconecte em Ajustes › WhatsApp.'
      and link = '/ajustes/whatsapp'
      and created_at >= pg_catalog.transaction_timestamp()
  ),
  (
    select count(*)::integer
    from public.profiles
    where role_key = 'admin'
      and active
  ),
  'the WhatsApp outage sends one exact notification per active admin'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'whatsapp_down'
      and user_id = '00000000-0000-4000-8000-000000011102'
      and created_at >= pg_catalog.transaction_timestamp()
  ),
  0,
  'managers do not receive WhatsApp outage notifications'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'whatsapp_down'
      and user_id = '00000000-0000-4000-8000-000000011104'
      and created_at >= pg_catalog.transaction_timestamp()
  ),
  0,
  'inactive admins do not receive WhatsApp outage notifications'
);

select public.monitor_system_health(
  pg_catalog.transaction_timestamp() + interval '1 minute'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'whatsapp_down'
      and title = 'WhatsApp desconectado há mais de 5 minutos'
      and created_at >= pg_catalog.transaction_timestamp()
  ),
  (
    select count(*)::integer
    from public.profiles
    where role_key = 'admin'
      and active
  ),
  'repeated monitor runs do not duplicate an active WhatsApp alert'
);

update public.channels
set
  status = 'connected',
  last_connected_at = pg_catalog.transaction_timestamp()
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

update public.channels
set status = 'disconnected'
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

update public.channels
set disconnected_since =
  pg_catalog.transaction_timestamp() - interval '1 minute'
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

select public.monitor_system_health(
  pg_catalog.transaction_timestamp() + interval '2 minutes'
);

select is(
  (
    select active_since
    from public.system_alerts
    where kind = 'whatsapp_down'
  ),
  pg_catalog.transaction_timestamp() - interval '6 minutes',
  'a brief reconnect and disconnect keeps the WhatsApp alert active'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'whatsapp_down'
      and title = 'WhatsApp reconectado'
      and created_at >= pg_catalog.transaction_timestamp()
  ),
  0,
  'a brief reconnect and disconnect does not send a recovery notice'
);

update public.channels
set
  status = 'connected',
  last_connected_at = pg_catalog.transaction_timestamp() + interval '2 minutes'
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

select public.monitor_system_health(
  pg_catalog.transaction_timestamp() + interval '3 minutes'
);

select is(
  (
    select active_since
    from public.system_alerts
    where kind = 'whatsapp_down'
  ),
  null::timestamptz,
  'reconnection resolves the active WhatsApp alert'
);

select is(
  (
    select resolved_at
    from public.system_alerts
    where kind = 'whatsapp_down'
  ),
  pg_catalog.transaction_timestamp() + interval '3 minutes',
  'reconnection records the resolution time'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'whatsapp_down'
      and title = 'WhatsApp reconectado'
      and link = '/ajustes/sistema'
      and created_at >= pg_catalog.transaction_timestamp()
  ),
  (
    select count(*)::integer
    from public.profiles
    where role_key = 'admin'
      and active
  ),
  'recovery sends one notification per active admin'
);

select is(
  (
    select disconnected_since
    from public.channels
    order by created_at
    limit 1
  ),
  null::timestamptz,
  'reconnection clears the disconnected timestamp'
);

update public.channels
set status = 'disconnected'
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

select is(
  (
    select disconnected_since
    from public.channels
    order by created_at
    limit 1
  ),
  pg_catalog.transaction_timestamp(),
  'connected to disconnected sets the timestamp'
);

update public.channels
set status = 'logged_out'
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

select is(
  (
    select disconnected_since
    from public.channels
    order by created_at
    limit 1
  ),
  pg_catalog.transaction_timestamp(),
  'non-connected status changes preserve the timestamp'
);

update public.channels
set status = 'connected'
where id = (
  select channel.id
  from public.channels as channel
  order by channel.created_at
  limit 1
);

select is(
  (
    select disconnected_since
    from public.channels
    order by created_at
    limit 1
  ),
  null::timestamptz,
  'becoming connected clears the timestamp'
);

select is(
  (
    select count(*)::integer
    from public.worker_heartbeats
  ),
  0,
  'fresh-install test has no worker heartbeats'
);

select public.monitor_system_health(
  pg_catalog.transaction_timestamp() + interval '10 minutes'
);

select is(
  (
    select active_since
    from public.system_alerts
    where kind = 'worker_down'
  ),
  null::timestamptz,
  'fresh install without heartbeats does not alert'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'worker_down'
      and created_at >= pg_catalog.transaction_timestamp()
  ),
  0,
  'fresh install without heartbeats does not notify admins'
);

insert into public.worker_heartbeats (
  worker_id,
  app_env,
  started_at,
  last_beat_at,
  has_lock,
  queue_depth,
  loop_lag_ms,
  channel_status
)
values (
  't11.1-system-monitor-test',
  'test',
  pg_catalog.transaction_timestamp() - interval '10 minutes',
  pg_catalog.transaction_timestamp() - interval '6 minutes',
  false,
  0,
  0,
  'connected'
);

select public.monitor_system_health(pg_catalog.transaction_timestamp());

select is(
  (
    select active_since
    from public.system_alerts
    where kind = 'worker_down'
  ),
  pg_catalog.transaction_timestamp() - interval '6 minutes',
  'a worker heartbeat older than six minutes activates the worker alert'
);

select is(
  (
    select count(*)::integer
    from public.notifications
    where type = 'worker_down'
      and title = 'Servidor de mensagens parado'
      and body like 'Sem sinal do servidor desde __:__ (horário da loja).'
      and link = '/ajustes/sistema'
      and created_at >= pg_catalog.transaction_timestamp()
  ),
  (
    select count(*)::integer
    from public.profiles
    where role_key = 'admin'
      and active
  ),
  'a worker outage sends one notification per active admin'
);

insert into public.worker_heartbeats (
  worker_id,
  app_env,
  started_at,
  last_beat_at,
  has_lock,
  queue_depth,
  loop_lag_ms,
  channel_status
)
values (
  't11.1-system-monitor-standby',
  'test',
  pg_catalog.transaction_timestamp() - interval '10 minutes',
  pg_catalog.transaction_timestamp(),
  false,
  0,
  0,
  'connected'
);

select public.monitor_system_health(pg_catalog.transaction_timestamp());

select is(
  (
    select active_since
    from public.system_alerts
    where kind = 'worker_down'
  ),
  null::timestamptz,
  'a fresh standby heartbeat prevents a worker-down alert'
);

select ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'public.monitor_system_health(timestamptz)',
    'execute'
  ),
  'authenticated users cannot execute the monitor'
);

select is(
  (
    select count(*)::integer
    from cron.job
    where jobname = 'zenthor-system-monitor'
  ),
  1,
  'the system monitor cron job is scheduled exactly once'
);

set local role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000011102","role":"authenticated"}',
  true
);

select ok(
  pg_temp.sqlstate_is('select public.system_status()', '42501'),
  'managers cannot call system_status'
);

select is(
  (select count(*)::integer from public.system_alerts),
  0,
  'managers cannot read system alerts'
);

select ok(
  pg_temp.sqlstate_is(
    'insert into public.system_alerts (kind) values (''whatsapp_down'')',
    '42501'
  ),
  'authenticated clients cannot write system alerts'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000011103","role":"authenticated"}',
  true
);

select ok(
  pg_temp.sqlstate_is('select public.system_status()', '42501'),
  'sellers cannot call system_status'
);

select is(
  (select count(*)::integer from public.system_alerts),
  0,
  'sellers cannot read system alerts'
);

reset role;
insert into public.roles (key, name_pt, is_system)
values ('system_status_test', 'Acesso de sistema de teste', false);
insert into public.role_permissions (role_key, permission_key)
values ('system_status_test', 'system.manage');
insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values (
  '00000000-0000-4000-8000-000000011105',
  't11-1-system-manager@example.test',
  '{"role":"system_status_test"}',
  '{"full_name":"T11.1 System Manager"}'
);
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000011105","role":"authenticated"}',
  true
);
select ok(
  jsonb_typeof(public.system_status() -> 'now') = 'string',
  'a custom role with system.manage can call system_status'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000011101","role":"authenticated"}',
  true
);

select ok(
  (
    select jsonb_typeof(public.system_status() -> 'now') = 'string'
      and jsonb_typeof(public.system_status() -> 'workers') = 'array'
      and jsonb_typeof(public.system_status() -> 'channel') = 'object'
      and jsonb_typeof(public.system_status() -> 'jobs') = 'object'
      and jsonb_typeof(public.system_status() -> 'alerts') = 'array'
  ),
  'admins receive the complete system status shape'
);

select ok(
  (
    select (public.system_status() -> 'jobs') ?& array[
      'pending',
      'due',
      'running',
      'failed_24h',
      'recent_failures'
    ]
  ),
  'the jobs status includes all queue fields'
);

select ok(
  (
    select (public.system_status() -> 'channel') ?& array[
      'label',
      'phone_e164',
      'status',
      'last_connected_at',
      'disconnected_since',
      'last_error'
    ]
      and (public.system_status() -> 'workers' -> 0) ?& array[
        'worker_id',
        'app_env',
        'started_at',
        'last_beat_at',
        'has_lock',
        'queue_depth',
        'loop_lag_ms',
        'channel_status'
      ]
      and (public.system_status() -> 'alerts' -> 0) ?& array[
        'kind',
        'active_since',
        'notified_at',
        'resolved_at'
      ]
  ),
  'admins receive the worker, channel, and alert row fields'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select finish();
rollback;
