begin;

select plan(27);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000000201',
    'pipeline-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"Pipeline Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000000202',
    'pipeline-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Pipeline Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000000203',
    'pipeline-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"Pipeline Admin"}'
  );

select is(
  (select count(*)::integer from public.pipeline_stages),
  8,
  'eight pipeline stages are seeded'
);
select is(
  (select count(*)::integer from public.lost_reasons),
  8,
  'eight lost reasons are seeded'
);
select results_eq(
  $$
    select label, recovery_delay_days
    from public.lost_reasons
    order by position
  $$,
  $$
    values
      ('Preço'::text, 30::integer),
      ('Forma de pagamento'::text, 30::integer),
      ('Comprou em outro lugar'::text, null::integer),
      ('Mora longe / outra cidade'::text, null::integer),
      ('Parou de responder'::text, 15::integer),
      ('Modelo ou cor indisponível'::text, null::integer),
      ('Só pesquisando'::text, 45::integer),
      ('Outro'::text, null::integer)
  $$,
  'system lost reasons have their configured recovery delays'
);
select is(
  (select count(*)::integer from public.source_details),
  8,
  'eight source details are seeded'
);
select is(
  (select count(*)::integer from public.app_settings),
  1,
  'one app settings row is seeded'
);

set local role authenticated;

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000203',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    delete from public.pipeline_stages
    where system_kind = 'new_lead'
  $$,
  '23514',
  'System pipeline stages cannot be deleted',
  'admin cannot delete a system stage'
);
select throws_ok(
  $$
    update public.pipeline_stages
    set active = false
    where system_kind = 'new_lead'
  $$,
  '23514',
  'System pipeline stage phase, kind, and active status are protected',
  'admin cannot deactivate a system stage'
);
select throws_ok(
  $$
    update public.pipeline_stages
    set phase = 'sales'
    where system_kind = 'new_lead'
  $$,
  '23514',
  'System pipeline stage phase, kind, and active status are protected',
  'admin cannot move a system stage to another phase'
);
select lives_ok(
  $$
    update public.pipeline_stages
    set name = 'Novo lead qualificado'
    where system_kind = 'new_lead'
  $$,
  'admin can rename a system stage'
);
select is(
  (
    select name
    from public.pipeline_stages
    where system_kind = 'new_lead'
  ),
  'Novo lead qualificado',
  'system stage rename is saved'
);
select lives_ok(
  $$
    insert into public.pipeline_stages (name, phase, position)
    values ('Personalizada', 'presales', 4)
  $$,
  'admin can add a custom stage'
);
select is(
  (select count(*)::integer from public.pipeline_stages where system_kind is null),
  1,
  'custom stage is saved'
);
select lives_ok(
  $$
    delete from public.pipeline_stages
    where system_kind is null
  $$,
  'admin can delete a custom stage'
);
select is(
  (select count(*)::integer from public.pipeline_stages where system_kind is null),
  0,
  'custom stage is deleted'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000201',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    insert into public.pipeline_stages (name, phase, position)
    values ('Seller stage', 'presales', 4)
  $$,
  '42501',
  'new row violates row-level security policy for table "pipeline_stages"',
  'seller cannot insert a pipeline stage'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000203',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.reorder_pipeline_stages(
      'presales',
      array(
        select id
        from public.pipeline_stages
        where phase = 'presales'
        order by position desc
      )
    )
  $$,
  'admin can reorder stages'
);
select is(
  (
    select system_kind::text
    from public.pipeline_stages
    where phase = 'presales'
      and position = 1
  ),
  'qualified',
  'admin reorder changes stage positions'
);
select throws_ok(
  $$
    select public.reorder_pipeline_stages(
      'presales',
      array(
        select id
        from public.pipeline_stages
        where phase = 'sales'
        limit 1
      )
    )
  $$,
  '22023',
  'Stage IDs must match all stages in the requested phase',
  'reordering rejects a mismatched id set'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000201',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    select public.reorder_pipeline_stages(
      'presales',
      array(
        select id
        from public.pipeline_stages
        where phase = 'presales'
        order by position desc
      )
    )
  $$,
  'seller reorder request completes without an update permission'
);
select is(
  (
    select system_kind::text
    from public.pipeline_stages
    where phase = 'presales'
      and position = 1
  ),
  'qualified',
  'seller reorder leaves stage positions unchanged'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000202',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    insert into public.tags (name)
    values ('Pilot')
  $$,
  'manager can insert a tag'
);
select is(
  (select count(*)::integer from public.tags where name = 'Pilot'),
  1,
  'manager tag insert is saved'
);
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000201',
    'role',
    'authenticated'
  )::text,
  true
);
select throws_ok(
  $$
    insert into public.tags (name)
    values ('seller tag')
  $$,
  '42501',
  'new row violates row-level security policy for table "tags"',
  'seller cannot insert a tag'
);
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000202',
    'role',
    'authenticated'
  )::text,
  true
);
select throws_ok(
  $$
    insert into public.tags (name)
    values ('pILOT')
  $$,
  '23505',
  'duplicate key value violates unique constraint "tags_name_lower_unique"',
  'tag names are unique regardless of case'
);
select throws_ok(
  $$
    insert into public.tags (name, color)
    values ('Bad color', 'red')
  $$,
  '23514',
  'new row for relation "tags" violates check constraint "tags_color_valid"',
  'tag color must be a six-digit hex value'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000203',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    insert into public.lost_reasons (label, recovery_delay_days, position)
    values ('Invalid delay', 0, 9)
  $$,
  '23514',
  'new row for relation "lost_reasons" violates check constraint "lost_reasons_recovery_delay_days_valid"',
  'recovery delay must be between one and 365 days'
);
select throws_ok(
  $$
    delete from public.lost_reasons
    where system_kind = 'price'
  $$,
  '23514',
  'System lost reasons cannot be deleted',
  'admin cannot delete a system lost reason'
);

reset role;

select * from finish();
rollback;
