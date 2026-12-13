begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000006901',
    't6-tasks-owner@example.test',
    '{"role":"seller"}',
    '{"full_name":"Task Contact Owner"}'
  ),
  (
    '00000000-0000-0000-0000-000000006902',
    't6-tasks-assignee@example.test',
    '{"role":"seller"}',
    '{"full_name":"Task Assignee"}'
  );

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id
)
values
  (
    '00000000-0000-0000-0000-000000006911',
    'Owner Contact',
    '+5511987656901',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006901'
  ),
  (
    '00000000-0000-0000-0000-000000006912',
    'Another Owner Contact',
    '+5511987656902',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000006901'
  );

insert into public.tasks (
  id,
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  origin
)
values (
  '00000000-0000-0000-0000-000000006921',
  'Restricted contact task',
  'call',
  '00000000-0000-0000-0000-000000006911',
  '00000000-0000-0000-0000-000000006902',
  pg_catalog.now(),
  'manual'
);

set local role authenticated;

select set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub',
    '00000000-0000-0000-0000-000000006902',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    update public.tasks
    set title = 'Updated restricted contact task'
    where id = '00000000-0000-0000-0000-000000006921'
  $$,
  'assignee can update a task while its contact remains unchanged'
);

select is(
  (
    select title
    from public.tasks
    where id = '00000000-0000-0000-0000-000000006921'
  ),
  'Updated restricted contact task',
  'restricted-contact task title update is saved'
);

select throws_ok(
  $$
    update public.tasks
    set contact_id = '00000000-0000-0000-0000-000000006912'
    where id = '00000000-0000-0000-0000-000000006921'
  $$,
  '42501',
  'Task contact is not visible to current user',
  'assignee cannot change a task to another invisible contact'
);

select lives_ok(
  $$
    update public.tasks
    set contact_id = null
    where id = '00000000-0000-0000-0000-000000006921'
  $$,
  'assignee can clear a restricted task contact'
);

select is(
  (
    select contact_id
    from public.tasks
    where id = '00000000-0000-0000-0000-000000006921'
  ),
  null::uuid,
  'cleared task contact is saved'
);

select * from finish();
rollback;
