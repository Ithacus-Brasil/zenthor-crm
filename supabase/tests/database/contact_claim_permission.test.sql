begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.roles (key, name_pt, is_system)
values ('claimless_test', 'Sem permissão de claim', false);

insert into public.role_permissions (role_key, permission_key)
values ('claimless_test', 'contacts.view_all');

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-4000-8000-000000015601',
    'claimless@example.test',
    '{"role":"claimless_test"}',
    '{"full_name":"Claimless User"}'
  ),
  (
    '00000000-0000-4000-8000-000000015602',
    'claim-permitted@example.test',
    '{"role":"seller"}',
    '{"full_name":"Claim Permitted User"}'
  );

insert into public.contacts (id, name, assignee_kind, assignee_user_id)
values (
  '00000000-0000-4000-8000-000000015611',
  'Claim Permission Fixture',
  'none',
  null
);
insert into public.contacts (
  id,
  name,
  stage_id,
  assignee_kind,
  assignee_user_id
)
values (
  '00000000-0000-4000-8000-000000015612',
  'AI assignment clearing fixture',
  (select id from public.pipeline_stages where system_kind = 'ai_handling'),
  'ai',
  null
);

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000015601","role":"authenticated"}',
  true
);
set local role authenticated;

select throws_ok(
  $$
    update public.contacts
    set assignee_kind = 'user',
        assignee_user_id = '00000000-0000-4000-8000-000000015601'
    where id = '00000000-0000-4000-8000-000000015611'
  $$,
  '42501',
  'Claiming unassigned contacts requires contacts.claim',
  'a seller without contacts.claim cannot claim an unassigned contact'
);
select throws_ok(
  $$
    update public.contacts
    set assignee_kind = 'none',
        assignee_user_id = null
    where id = '00000000-0000-4000-8000-000000015612'
  $$,
  '42501',
  'Reassigning contacts requires contacts.reassign',
  'a seller without contacts.reassign cannot clear an AI assignment without a stage move'
);
select lives_ok(
  $$
    update public.contacts
    set stage_id = (
          select id
          from public.pipeline_stages
          where system_kind = 'disqualified'
        ),
        assignee_kind = 'none',
        assignee_user_id = null
    where id = '00000000-0000-4000-8000-000000015612'
  $$,
  'a seller without contacts.reassign can disqualify a contact and clear its AI assignment'
);
select ok(
  (
    select stage.system_kind = 'disqualified'::public.stage_system_kind
      and contact.assignee_kind = 'none'::public.assignee_kind
      and contact.assignee_user_id is null
    from public.contacts as contact
    join public.pipeline_stages as stage on stage.id = contact.stage_id
    where contact.id = '00000000-0000-4000-8000-000000015612'
  ),
  'clearing the AI assignment leaves the contact unassigned in Desqualificado'
);

reset role;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-000000015602","role":"authenticated"}',
  true
);
set local role authenticated;

select lives_ok(
  $$
    update public.contacts
    set assignee_kind = 'user',
        assignee_user_id = '00000000-0000-4000-8000-000000015602'
    where id = '00000000-0000-4000-8000-000000015611'
  $$,
  'a seller with contacts.claim can claim an unassigned contact'
);
select is(
  (
    select assignee_user_id
    from public.contacts
    where id = '00000000-0000-4000-8000-000000015611'
  ),
  '00000000-0000-4000-8000-000000015602'::uuid,
  'the allowed claim assigns the contact to that seller'
);

reset role;
select * from finish();
rollback;
