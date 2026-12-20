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
    '00000000-0000-4000-8000-000000012001',
    'whatsapp-stats-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"WhatsApp Stats Admin"}'
  ),
  (
    '00000000-0000-4000-8000-000000012002',
    'whatsapp-stats-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"WhatsApp Stats Seller"}'
  );

select has_column(
  'public',
  'channels',
  'account_type',
  'channels has account_type'
);
select has_column(
  'public',
  'channels',
  'history_sync_progress',
  'channels has history_sync_progress'
);
select has_column(
  'public',
  'channels',
  'history_sync_started_at',
  'channels has history_sync_started_at'
);
select has_column(
  'public',
  'channels',
  'history_sync_completed_at',
  'channels has history_sync_completed_at'
);
select has_table(
  'public',
  'channel_connection_events',
  'channel_connection_events exists'
);
select has_column(
  'public',
  'channel_connection_events',
  'id',
  'connection events have an id'
);
select has_column(
  'public',
  'channel_connection_events',
  'channel_id',
  'connection events have a channel_id'
);
select has_column(
  'public',
  'channel_connection_events',
  'kind',
  'connection events have a kind'
);
select has_column(
  'public',
  'channel_connection_events',
  'created_at',
  'connection events have a created_at'
);
select has_index(
  'public',
  'channel_connection_events',
  'channel_connection_events_channel_created_at_idx',
  'connection events are indexed by channel and newest first'
);
select ok(
  (
    select relation.relrowsecurity
    from pg_catalog.pg_class as relation
    where relation.oid = 'public.channel_connection_events'::regclass
  ),
  'connection events have row-level security enabled'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.channels
      set account_type = 'unknown'
      where id = (select id from public.channels order by created_at, id limit 1)$$,
    '23514'
  ),
  'account_type rejects unsupported values'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.channels
      set history_sync_progress = 101
      where id = (select id from public.channels order by created_at, id limit 1)$$,
    '23514'
  ),
  'history_sync_progress rejects values above 100'
);
select ok(
  pg_temp.sqlstate_is(
    $$update public.channels
      set history_sync_progress = -1
      where id = (select id from public.channels order by created_at, id limit 1)$$,
    '23514'
  ),
  'history_sync_progress rejects values below 0'
);
select ok(
  pg_temp.sqlstate_is(
    $$insert into public.channel_connection_events (channel_id, kind)
      select id, 'unknown'
      from public.channels
      order by created_at, id
      limit 1$$,
    '23514'
  ),
  'connection events reject unsupported kinds'
);

insert into public.channel_connection_events (channel_id, kind)
select id, 'connected'
from public.channels
order by created_at, id
limit 1;

select ok(
  (
    select id > 0 and created_at >= pg_catalog.transaction_timestamp()
    from public.channel_connection_events
    order by id desc
    limit 1
  ),
  'connection events generate an id and default created_at'
);

select is(
  (
    select count(*)::integer
    from cron.job
    where jobname = 'zenthor-channel-connection-events-retention'
      and schedule = '0 3 * * *'
      and command like '%interval ''30 days''%'
      and command like '%event.kind in (''connected'', ''reconnected'', ''logged_out'')%'
      and command like '%latest.kind in (''connected'', ''reconnected'', ''logged_out'')%'
      and command like '%latest.created_at desc%'
      and command like '%latest.id desc%'
  ),
  1,
  'daily retention preserves the latest connection event and is scheduled once'
);

delete from public.channel_connection_events
where channel_id = (
  select id
  from public.channels
  order by created_at, id
  limit 1
);

insert into public.channel_connection_events (channel_id, kind, created_at)
select channel.id, fixture.kind, pg_catalog.transaction_timestamp() - fixture.age
from (
  select id
  from public.channels
  order by created_at, id
  limit 1
) as channel
cross join (
  values
    ('connected'::text, interval '60 days'),
    ('connected'::text, interval '45 days'),
    ('disconnected'::text, interval '90 days')
) as fixture(kind, age);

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
  );

select is(
  (
    select count(*)::integer
    from public.channel_connection_events
    where channel_id = (
      select id from public.channels order by created_at, id limit 1
    )
      and created_at < pg_catalog.transaction_timestamp() - interval '30 days'
  ),
  1,
  'retention keeps one latest event older than 30 days'
);
select is(
  (
    select count(*)::integer
    from public.channel_connection_events
    where channel_id = (
      select id from public.channels order by created_at, id limit 1
    )
      and kind = 'connected'
      and created_at = pg_catalog.transaction_timestamp() - interval '45 days'
  ),
  1,
  'retention preserves the latest old connected event'
);
select is(
  (
    select count(*)::integer
    from public.channel_connection_events
    where channel_id = (
      select id from public.channels order by created_at, id limit 1
    )
      and created_at < pg_catalog.transaction_timestamp() - interval '50 days'
  ),
  0,
  'retention removes older connected and disconnected events'
);

select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.channel_connection_events',
    'insert'
  ),
  'authenticated users cannot insert connection events'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.channel_connection_events',
    'update'
  ),
  'authenticated users cannot update connection events'
);
select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.channel_connection_events',
    'delete'
  ),
  'authenticated users cannot delete connection events'
);

set local role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000012001","role":"authenticated"}',
  true
);

select is(
  (select count(*)::integer from public.channel_connection_events),
  1,
  'an admin with whatsapp.manage can select connection events'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000012002","role":"authenticated"}',
  true
);

select is(
  (select count(*)::integer from public.channel_connection_events),
  0,
  'a seller cannot select connection events'
);

reset role;

select * from finish();
rollback;
