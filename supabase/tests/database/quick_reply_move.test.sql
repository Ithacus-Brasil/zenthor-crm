begin;

select plan(3);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    'f7650000-0000-4000-8000-000000000001',
    'quick-reply-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Quick Reply Manager"}'
  ),
  (
    'f7650000-0000-4000-8000-000000000002',
    'quick-reply-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Quick Reply Seller"}'
  );

delete from public.quick_replies;

insert into public.quick_replies (
  id,
  shortcut,
  title,
  body,
  position
)
values
  (
    'f7650000-0000-4000-8000-000000000101',
    'move-a',
    'A',
    'First',
    4
  ),
  (
    'f7650000-0000-4000-8000-000000000102',
    'move-b',
    'B',
    'Second',
    4
  ),
  (
    'f7650000-0000-4000-8000-000000000103',
    'move-c',
    'C',
    'Third',
    11
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7650000-0000-4000-8000-000000000001',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.move_quick_reply(
      'f7650000-0000-4000-8000-000000000102',
      'down'
    )
  $$,
  'a manager can move a quick reply'
);

select results_eq(
  $$
    select shortcut, position
    from public.quick_replies
    where id in (
      'f7650000-0000-4000-8000-000000000101',
      'f7650000-0000-4000-8000-000000000102',
      'f7650000-0000-4000-8000-000000000103'
    )
    order by position
  $$,
  $$
    values
      ('move-a', 0),
      ('move-c', 1),
      ('move-b', 2)
  $$,
  'a move fixes duplicate positions and swaps with the neighbor'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    'f7650000-0000-4000-8000-000000000002',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    select public.move_quick_reply(
      'f7650000-0000-4000-8000-000000000101',
      'down'
    )
  $$,
  '42501',
  'Permission denied',
  'a seller cannot move quick replies'
);

select * from finish();
rollback;
