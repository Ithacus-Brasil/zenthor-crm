begin;

select plan(9);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7100000-0000-4000-8000-000000000001',
    'worker-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Worker Seller"}'
  ),
  (
    'f7100000-0000-4000-8000-000000000002',
    'worker-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Worker Admin"}'
  );

select has_table(
  'public',
  'worker_heartbeats',
  'worker heartbeat table exists'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.claim_jobs(text,text[],integer)',
    'execute'
  ),
  'authenticated cannot execute claim_jobs'
);

select ok(
  not has_function_privilege(
    'authenticated',
    'public.enqueue_job(text,jsonb,timestamp with time zone,text)',
    'execute'
  ),
  'authenticated cannot execute enqueue_job'
);

select is(
  public.enqueue_job(
    'worker.test',
    '{"value":"first"}'::jsonb,
    pg_catalog.now(),
    'worker-idempotency-test'
  ),
  public.enqueue_job(
    'worker.test',
    '{"value":"second"}'::jsonb,
    pg_catalog.now(),
    'worker-idempotency-test'
  ),
  'enqueue_job returns the existing id for an idempotency conflict'
);

insert into public.jobs (
  id,
  type,
  payload,
  status,
  attempts,
  max_attempts,
  locked_at,
  locked_by,
  idempotency_key
)
values (
  'f7100000-0000-4000-8000-000000000003',
  'worker.fail',
  '{}'::jsonb,
  'running',
  2,
  2,
  pg_catalog.now(),
  'worker-test',
  'worker-fail-test'
);

select public.fail_job(
  'f7100000-0000-4000-8000-000000000003',
  'expected failure',
  interval '30 seconds'
);

select is(
  (select status::text from public.jobs where id = 'f7100000-0000-4000-8000-000000000003'),
  'failed',
  'fail_job marks a job failed after max attempts'
);

select is(
  (select last_error from public.jobs where id = 'f7100000-0000-4000-8000-000000000003'),
  'expected failure',
  'fail_job saves the last error'
);

select is(
  (select locked_at from public.jobs where id = 'f7100000-0000-4000-8000-000000000003'),
  null,
  'fail_job clears the lock'
);

insert into public.worker_heartbeats (worker_id, app_env)
values ('worker-heartbeat-test', 'local');

set local role authenticated;

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7100000-0000-4000-8000-000000000002',
    'role',
    'authenticated'
  )::text,
  true
);

select results_eq(
  $$ select worker_id from public.worker_heartbeats $$,
  $$ values ('worker-heartbeat-test'::text) $$,
  'admin can read worker heartbeats'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7100000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (select count(*) from public.worker_heartbeats),
  0::bigint,
  'seller cannot read worker heartbeats'
);

select * from finish();
rollback;
