begin;

select no_plan();

insert into auth.users (
  id,
  email,
  raw_app_meta_data,
  raw_user_meta_data
)
values (
  '00000000-0000-0000-0000-000000007051',
  't7-template-validation-manager@example.test',
  '{"role":"manager"}',
  '{"full_name":"T7 Template Validation Manager"}'
);

set local role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000007051","role":"authenticated"}',
  true
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M5',
      true,
      '   ',
      '{"at":"09:00"}'
    )
  $$,
  '22023',
  'Invalid automation template',
  'whitespace-only automation templates are rejected'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M5',
      true,
      ' {name} {model} ',
      '{"at":"09:00"}'
    )
  $$,
  '22023',
  'Invalid automation template',
  'automation templates containing only variables and whitespace are rejected'
);

select * from finish();
rollback;
