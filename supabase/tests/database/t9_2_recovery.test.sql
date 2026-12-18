begin;

select no_plan();
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

select ok(
  (
    select
      pg_catalog.strpos(
        pg_catalog.lower(function_definition.source),
        'for update of contact'
      ) > 0
      and pg_catalog.strpos(
        pg_catalog.lower(function_definition.source),
        'for update of contact'
      ) < pg_catalog.strpos(
        pg_catalog.lower(function_definition.source),
        'for share'
      )
      and pg_catalog.strpos(
        pg_catalog.lower(function_definition.source),
        'for update of contact skip locked'
      ) = 0
    from (
      select pg_catalog.pg_get_functiondef(
        'public.process_back_in_stock(uuid,uuid)'::regprocedure
      ) as source
    ) as function_definition
  ),
  'process_back_in_stock locks contacts before the variant without skipping'
);

select ok(
  (
    select
      pg_catalog.strpos(
        pg_catalog.lower(function_definition.source),
        'with locked as'
      ) > 0
      and (
        select pg_catalog.count(*) = 2
        from pg_catalog.regexp_matches(
          pg_catalog.lower(function_definition.source),
          'contact\.id = any\(locked_contact_ids\)',
          'g'
        )
      )
    from (
      select pg_catalog.pg_get_functiondef(
        'public.process_back_in_stock(uuid,uuid)'::regprocedure
      ) as source
    ) as function_definition
  ),
  'process_back_in_stock counts and creates tasks only for locked contacts'
);

select ok(
  pg_catalog.strpos(
    pg_catalog.lower(
      pg_catalog.pg_get_functiondef(
        'public.process_recovery(timestamptz)'::regprocedure
      )
    ),
    'for update skip locked'
  ) > 0,
  'process_recovery continues to skip locked contacts'
);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000009201',
    't9-2-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"T9.2 Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000009202',
    't9-2-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T9.2 Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000009203',
    't9-2-inactive@example.test',
    '{"role":"seller"}',
    '{"full_name":"T9.2 Inactive"}'
  ),
  (
    '00000000-0000-0000-0000-000000009204',
    't9-2-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"T9.2 Admin"}'
  );

update public.profiles
set active = false
where id = '00000000-0000-0000-0000-000000009203';

select is(
  (
    select name_pt
    from public.automation_messages
    where code = 'M10'
  ),
  'Retomada de perdido',
  'M10 is seeded with its Portuguese name'
);

select is(
  (
    select timing
    from public.automation_messages
    where code = 'M10'
  ),
  '{"at":"10:00"}'::jsonb,
  'M10 is seeded for 10:00'
);

select is(
  (
    select send_mode::text
    from public.automation_messages
    where code = 'M10'
  ),
  'assisted',
  'M10 is seeded in assisted mode'
);

select ok(
  (
    select enabled
    from public.automation_messages
    where code = 'M10'
  ),
  'M10 is enabled by default'
);

select is(
  (
    select template
    from public.automation_messages
    where code = 'M10'
  ),
  'Oi, {name}! Aqui é da {store_name}. Faz um tempo que conversamos sobre a {model}. Ainda está procurando? Se quiser, te passo as condições de hoje.',
  'M10 is seeded with the recovery template'
);

select is(
  (
    select name_pt
    from public.automation_messages
    where code = 'M11'
  ),
  'Volta ao estoque',
  'M11 is seeded with its Portuguese name'
);

select is(
  (
    select timing
    from public.automation_messages
    where code = 'M11'
  ),
  '{}'::jsonb,
  'M11 is seeded with empty timing'
);

select is(
  (
    select send_mode::text
    from public.automation_messages
    where code = 'M11'
  ),
  'assisted',
  'M11 is seeded in assisted mode'
);

select ok(
  (
    select enabled
    from public.automation_messages
    where code = 'M11'
  ),
  'M11 is enabled by default'
);

select is(
  (
    select template
    from public.automation_messages
    where code = 'M11'
  ),
  'Oi, {name}! Boa notícia: a {model} que você queria chegou na {store_name}. Quer que eu separe uma para você ver?',
  'M11 is seeded with the back-in-stock template'
);

insert into public.products (id, brand, model, position)
values
  (
    '00000000-0000-0000-0000-000000009211',
    'Zenthor',
    'T9.2 ZTX',
    921
  ),
  (
    '00000000-0000-0000-0000-000000009212',
    'Zenthor',
    'T9.2 ZWS',
    922
  );

insert into public.product_variants (id, product_id, color, quantity)
values
  (
    '00000000-0000-0000-0000-000000009221',
    '00000000-0000-0000-0000-000000009211',
    'Branca',
    5
  ),
  (
    '00000000-0000-0000-0000-000000009222',
    '00000000-0000-0000-0000-000000009212',
    'Azul',
    5
  ),
  (
    '00000000-0000-0000-0000-000000009223',
    '00000000-0000-0000-0000-000000009211',
    'Cinza',
    0
  ),
  (
    '00000000-0000-0000-0000-000000009224',
    '00000000-0000-0000-0000-000000009211',
    'Preta',
    5
  ),
  (
    '00000000-0000-0000-0000-000000009225',
    '00000000-0000-0000-0000-000000009211',
    'Vermelha',
    5
  ),
  (
    '00000000-0000-0000-0000-000000009226',
    '00000000-0000-0000-0000-000000009212',
    'Verde',
    5
  );

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  model_interest_id,
  lost_reason_id,
  lost_at,
  recovery_date,
  opt_out,
  automations_paused
)
values
  (
    '00000000-0000-0000-0000-000000009231',
    'M10 Price Today',
    '+5511987659231',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'price'),
    '2030-01-01 12:00:00+00',
    '2030-01-10',
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009232',
    'M10 Payment Today',
    '+5511987659232',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'payment'),
    '2030-01-01 12:00:00+00',
    '2030-01-10',
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009233',
    'M10 Stopped Responding',
    '+5511987659233',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'stopped_responding'),
    '2030-01-01 12:00:00+00',
    '2030-01-09',
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009234',
    'M10 Just Browsing',
    '+5511987659234',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'just_browsing'),
    '2030-01-01 12:00:00+00',
    '2030-01-03',
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009235',
    'M10 Other Reason',
    '+5511987659235',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'bought_elsewhere'),
    '2030-01-01 12:00:00+00',
    '2030-01-04',
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009236',
    'M10 Too Old',
    '+5511987659236',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'price'),
    '2030-01-01 12:00:00+00',
    '2030-01-02',
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009237',
    'M10 Future',
    '+5511987659237',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'price'),
    '2030-01-01 12:00:00+00',
    '2030-01-11',
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009238',
    'M10 Not Lost',
    '+5511987659238',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'price'),
    '2030-01-01 12:00:00+00',
    '2030-01-10',
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009239',
    'M10 Opted Out',
    '+5511987659239',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'price'),
    '2030-01-01 12:00:00+00',
    '2030-01-10',
    true,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009240',
    'M10 Paused',
    '+5511987659240',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'price'),
    '2030-01-01 12:00:00+00',
    '2030-01-10',
    false,
    true
  ),
  (
    '00000000-0000-0000-0000-000000009241',
    'M10 Unassigned',
    '+5511987659241',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'none',
    null,
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'price'),
    '2030-01-01 12:00:00+00',
    '2030-01-10',
    false,
    false
  ),
  (
    '00000000-0000-0000-0000-000000009242',
    'M10 Inactive Assignee',
    '+5511987659242',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009203',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'price'),
    '2030-01-01 12:00:00+00',
    '2030-01-10',
    false,
    false
  );

select is(
  public.process_recovery('2030-01-10 12:00:00+00'::timestamptz)
    ->> 'recovery_created',
  '5',
  'M10 creates tasks for lost contacts due today through seven days ago'
);

select is(
  (
    select title
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009231'
      and origin = 'recovery'
  ),
  'Retomar contato perdido por preço',
  'M10 uses the price title'
);

select is(
  (
    select title
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009232'
      and origin = 'recovery'
  ),
  'Retomar contato perdido por forma de pagamento',
  'M10 uses the payment title'
);

select is(
  (
    select title
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009233'
      and origin = 'recovery'
  ),
  'Retomar contato que parou de responder',
  'M10 uses the stopped responding title'
);

select is(
  (
    select title
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009234'
      and origin = 'recovery'
  ),
  'Retomar contato que só estava pesquisando',
  'M10 uses the just browsing title'
);

select is(
  (
    select title
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009235'
      and origin = 'recovery'
  ),
  'Retomar contato perdido (Comprou em outro lugar)',
  'M10 includes the lost-reason label for other reasons'
);

select is(
  (
    select due_at
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009231'
      and origin = 'recovery'
  ),
  '2030-01-10 13:00:00+00'::timestamptz,
  'M10 schedules for 10:00 in the store timezone even before it is due'
);

select ok(
  (
    select due_at > '2030-01-10 12:00:00+00'::timestamptz
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009231'
      and origin = 'recovery'
  ),
  'M10 creates the not-yet-due task'
);

select is(
  (
    select suggested_message
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009231'
      and origin = 'recovery'
  ),
  (
    select template
    from public.automation_messages
    where code = 'M10'
  ),
  'M10 stores the raw template for later message resolution'
);

select is(
  public.process_recovery('2030-01-10 12:00:00+00'::timestamptz)
    ->> 'recovery_created',
  '0',
  'M10 deduplicates repeated processing for the same recovery date'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  lost_reason_id,
  lost_at,
  recovery_date
)
values (
  '00000000-0000-0000-0000-000000009243',
  'M10 Disabled',
  '+5511987659243',
  (select id from public.pipeline_stages where system_kind = 'lost'),
  'user',
  '00000000-0000-0000-0000-000000009201',
  (select id from public.lost_reasons where system_kind = 'price'),
  '2030-01-01 12:00:00+00',
  '2030-01-10'
);

update public.automation_messages
set enabled = false
where code = 'M10';

select is(
  public.process_recovery('2030-01-10 12:00:00+00'::timestamptz)
    ->> 'recovery_created',
  '0',
  'disabled M10 does not create recovery tasks'
);

update public.automation_messages
set enabled = true
where code = 'M10';

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  lost_reason_id,
  lost_at,
  recovery_date
)
values (
  '00000000-0000-0000-0000-000000009244',
  'M10 Global Disabled',
  '+5511987659244',
  (select id from public.pipeline_stages where system_kind = 'lost'),
  'user',
  '00000000-0000-0000-0000-000000009201',
  (select id from public.lost_reasons where system_kind = 'price'),
  '2030-01-01 12:00:00+00',
  '2030-01-10'
);

update public.app_settings
set automations_enabled = false
where id = 1;

select is(
  public.process_recovery('2030-01-10 12:00:00+00'::timestamptz)
    ->> 'recovery_created',
  '0',
  'global automation switch prevents M10 recovery tasks'
);

update public.app_settings
set automations_enabled = true
where id = 1;

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  model_interest_id,
  lost_reason_id,
  lost_at,
  lost_variant_id,
  lost_back_in_stock_alert
)
values
  (
    '00000000-0000-0000-0000-000000009251',
    'Back In Stock Seller One',
    '+5511987659251',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009252',
    'Back In Stock Seller Two',
    '+5511987659252',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009253',
    'Back In Stock Manager',
    '+5511987659253',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009202',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009254',
    'Back In Stock Unassigned',
    '+5511987659254',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'none',
    null,
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009255',
    'Back In Stock Opted Out',
    '+5511987659255',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009256',
    'Back In Stock Paused',
    '+5511987659256',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009257',
    'Back In Stock Wrong Variant',
    '+5511987659257',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009212',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009222',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009258',
    'Back In Stock Alert Disabled',
    '+5511987659258',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    false
  ),
  (
    '00000000-0000-0000-0000-000000009259',
    'Back In Stock Not Lost',
    '+5511987659259',
    (select id from public.pipeline_stages where system_kind = 'negotiating'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009260',
    'Back In Stock Inactive Assignee',
    '+5511987659260',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009203',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009261',
    'Back In Stock Existing Open Task',
    '+5511987659261',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009262',
    'Back In Stock M11 Disabled',
    '+5511987659262',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009212',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009222',
    true
  );

update public.contacts
set opt_out = true
where id = '00000000-0000-0000-0000-000000009255';

update public.contacts
set automations_paused = true
where id = '00000000-0000-0000-0000-000000009256';

insert into public.tasks (
  id,
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  priority,
  origin,
  variant_id,
  dedupe_key
)
values (
  '00000000-0000-0000-0000-000000009271',
  'Existing back-in-stock task',
  'whatsapp',
  '00000000-0000-0000-0000-000000009261',
  '00000000-0000-0000-0000-000000009201',
  '2030-01-10 13:00:00+00',
  'high',
  'back_in_stock',
  '00000000-0000-0000-0000-000000009221',
  'back_in_stock:existing:contact'
);

update public.automation_messages
set enabled = false
where code = 'M11';

select is(
  public.process_back_in_stock(
    '00000000-0000-0000-0000-000000009222',
    '00000000-0000-0000-0000-000000009281'
  )->>'tasks_created',
  '0',
  'disabled M11 does not create back-in-stock tasks'
);

update public.automation_messages
set enabled = true
where code = 'M11';

create temporary table t9_2_m11_assigned_result (counts jsonb);

insert into t9_2_m11_assigned_result (counts)
values (
  public.process_back_in_stock(
    '00000000-0000-0000-0000-000000009221',
    '00000000-0000-0000-0000-000000009282'
  )
);

select is(
  (select counts->>'tasks_created' from t9_2_m11_assigned_result),
  '3',
  'M11 creates one task for each eligible active assignee'
);

select is(
  (select counts->>'unassigned_contacts' from t9_2_m11_assigned_result),
  '2',
  'M11 counts eligible unassigned contacts'
);

select is(
  public.process_back_in_stock(
    '00000000-0000-0000-0000-000000009221',
    '00000000-0000-0000-0000-000000009282'
  )->>'tasks_created',
  '0',
  'M11 retries do not create duplicate tasks'
);

select is(
  (
    select title
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009251'
      and origin = 'back_in_stock'
      and dedupe_key like 'back_in_stock:00000000-0000-0000-0000-000000009282:%'
  ),
  'T9.2 ZTX Branca voltou ao estoque',
  'M11 uses model and color without the brand in the task title'
);

select is(
  (
    select suggested_message
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009251'
      and dedupe_key like 'back_in_stock:00000000-0000-0000-0000-000000009282:%'
  ),
  'Oi, {name}! Boa notícia: a T9.2 ZTX Branca que você queria chegou na {store_name}. Quer que eu separe uma para você ver?',
  'M11 substitutes only the model variable'
);

select is(
  (
    select priority::text
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009251'
      and dedupe_key like 'back_in_stock:00000000-0000-0000-0000-000000009282:%'
  ),
  'high',
  'M11 tasks have high priority'
);

select is(
  (
    select variant_id
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009251'
      and dedupe_key like 'back_in_stock:00000000-0000-0000-0000-000000009282:%'
  ),
  '00000000-0000-0000-0000-000000009221'::uuid,
  'M11 tasks are linked to the variant'
);

select is(
  (
    select body
    from public.notifications
    where user_id = '00000000-0000-0000-0000-000000009201'
      and title = 'T9.2 ZTX Branca voltou ao estoque'
      and link like '/tarefas?tarefa=%'
  ),
  'Avisar 2 cliente(s) perdido(s) por modelo ou cor indisponível',
  'M11 groups the seller notification by assignee'
);

select ok(
  (
    select notification.link like
      '/tarefas?tarefa=' || task.id::text
    from public.notifications as notification
    join public.tasks as task
      on task.id = substring(notification.link from 17)::uuid
    where notification.user_id = '00000000-0000-0000-0000-000000009201'
      and notification.title = 'T9.2 ZTX Branca voltou ao estoque'
      and notification.link like '/tarefas?tarefa=%'
    limit 1
  ),
  'M11 task notification links to one of the created tasks'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.type = 'back_in_stock'
      and notification.title = 'T9.2 ZTX Branca voltou ao estoque'
      and notification.body = '2 cliente(s) sem responsável esperando'
      and notification.link = '/contatos'
      and notification.user_id in (
        '00000000-0000-0000-0000-000000009202',
        '00000000-0000-0000-0000-000000009204'
      )
  ),
  4,
  'M11 notifies active managers and admins about unassigned matches'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.type = 'back_in_stock'
      and notification.title = 'T9.2 ZTX Branca voltou ao estoque'
      and notification.user_id in (
        '00000000-0000-0000-0000-000000009201',
        '00000000-0000-0000-0000-000000009202',
        '00000000-0000-0000-0000-000000009204'
      )
  ),
  6,
  'M11 creates one notification per assignee and active manager/admin'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  model_interest_id,
  lost_reason_id,
  lost_at,
  lost_variant_id,
  lost_back_in_stock_alert
)
values
  (
    '00000000-0000-0000-0000-000000009264',
    'Back In Stock Unassigned Only',
    '+5511987659264',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'none',
    null,
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009224',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009265',
    'Back In Stock Inactive Only',
    '+5511987659265',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009203',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009224',
    true
  );

create temporary table t9_2_m11_unassigned_result (counts jsonb);

insert into t9_2_m11_unassigned_result (counts)
values (
  public.process_back_in_stock(
    '00000000-0000-0000-0000-000000009224',
    '00000000-0000-0000-0000-000000009287'
  )
);

select is(
  (select counts->>'tasks_created' from t9_2_m11_unassigned_result),
  '0',
  'M11 creates no tasks when all matches are unassigned'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.tasks
    where contact_id in (
      '00000000-0000-0000-0000-000000009264',
      '00000000-0000-0000-0000-000000009265'
    )
      and origin = 'back_in_stock'
  ),
  0,
  'M11 has no eligible assignee tasks in the unassigned-only case'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.notifications as notification
    where notification.type = 'back_in_stock'
      and notification.title = 'T9.2 ZTX Preta voltou ao estoque'
      and notification.body = '2 cliente(s) sem responsável esperando'
      and notification.link = '/contatos'
      and notification.user_id in (
        '00000000-0000-0000-0000-000000009202',
        '00000000-0000-0000-0000-000000009204'
      )
  ),
  2,
  'M11 notifies the test manager and admin when every match is unassigned'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.tasks
    where contact_id in (
      '00000000-0000-0000-0000-000000009254',
      '00000000-0000-0000-0000-000000009255',
      '00000000-0000-0000-0000-000000009256',
      '00000000-0000-0000-0000-000000009257',
      '00000000-0000-0000-0000-000000009258',
      '00000000-0000-0000-0000-000000009259',
      '00000000-0000-0000-0000-000000009260',
      '00000000-0000-0000-0000-000000009261',
      '00000000-0000-0000-0000-000000009262'
    )
      and origin = 'back_in_stock'
      and dedupe_key like 'back_in_stock:00000000-0000-0000-0000-000000009282:%'
  ),
  0,
  'M11 excludes opted out, paused, mismatched, inactive, open-task and wrong-stage contacts'
);

update public.tasks
set status = 'done'
where contact_id = '00000000-0000-0000-0000-000000009251'
  and dedupe_key like 'back_in_stock:00000000-0000-0000-0000-000000009282:%';

select is(
  public.process_back_in_stock(
    '00000000-0000-0000-0000-000000009221',
    '00000000-0000-0000-0000-000000009283'
  )->>'tasks_created',
  '1',
  'M11 creates a new task for a completed contact on a later stock job'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  model_interest_id,
  lost_reason_id,
  lost_at,
  lost_variant_id,
  lost_back_in_stock_alert
)
values (
  '00000000-0000-0000-0000-000000009263',
  'Back In Stock Global Disabled',
  '+5511987659263',
  (select id from public.pipeline_stages where system_kind = 'lost'),
  'user',
  '00000000-0000-0000-0000-000000009201',
  '00000000-0000-0000-0000-000000009211',
  (select id from public.lost_reasons where system_kind = 'unavailable'),
  '2030-01-01 12:00:00+00',
  '00000000-0000-0000-0000-000000009221',
  true
);

update public.app_settings
set automations_enabled = false
where id = 1;

select is(
  public.process_back_in_stock(
    '00000000-0000-0000-0000-000000009221',
    '00000000-0000-0000-0000-000000009284'
  )->>'tasks_created',
  '0',
  'global automation switch prevents M11 tasks'
);

update public.app_settings
set automations_enabled = true
where id = 1;

select is(
  public.process_back_in_stock(
    '00000000-0000-0000-0000-000000009299',
    '00000000-0000-0000-0000-000000009285'
  )->>'tasks_created',
  '0',
  'M11 returns early for a missing variant'
);

update public.product_variants
set quantity = 0
where id = '00000000-0000-0000-0000-000000009221';

select is(
  public.process_back_in_stock(
    '00000000-0000-0000-0000-000000009221',
    '00000000-0000-0000-0000-000000009286'
  )->>'tasks_created',
  '0',
  'M11 returns early when the variant is re-zeroed'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000009202","role":"authenticated"}',
  true
);

select lives_ok(
  $$
    select public.update_automation_message(
      'M10',
      true,
      'Oi, {name}! {model} na {store_name}.',
      '{"at":"10:00"}'::jsonb
    )
  $$,
  'M10 accepts its exact supported timing shape'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M10',
      true,
      'Oi, {name}!',
      '{"at":"07:00"}'::jsonb
    )
  $$,
  '22023',
  'Invalid M10 timing',
  'M10 rejects times outside the M7 time range'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M10',
      true,
      'Oi, {name}!',
      '{"at":"10:00","extra":true}'::jsonb
    )
  $$,
  '22023',
  'Invalid M10 timing',
  'M10 rejects extra timing keys'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M11',
      true,
      'Oi, {name}!',
      '{"at":"10:00"}'::jsonb
    )
  $$,
  '22023',
  'Invalid M11 timing',
  'M11 requires an empty timing object'
);

select throws_ok(
  $$
    select public.update_automation_message(
      'M11',
      true,
      'Oi, {unknown}!',
      '{}'::jsonb
    )
  $$,
  '22023',
  'Unknown automation template variable',
  'M10 and M11 retain the automation variable whitelist'
);

select lives_ok(
  $$
    select public.update_automation_message(
      'M11',
      true,
      'Oi, {name}! {model} na {store_name}.',
      '{}'::jsonb
    )
  $$,
  'M11 accepts its empty timing object'
);

select lives_ok(
  $$
    select public.update_automation_message(
      'M9',
      true,
      'Oi, {name}! {model} na {store_name}.',
      '{"days":[1,3,7]}'::jsonb
    )
  $$,
  'existing M5-M9 updates retain their legacy scheduling behavior'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  model_interest_id,
  lost_reason_id,
  lost_at,
  lost_variant_id,
  lost_back_in_stock_alert
)
values
  (
    '00000000-0000-0000-0000-000000009266',
    'Leaving Lost For Won',
    '+5511987659266',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009267',
    'Leaving Lost For Negotiation',
    '+5511987659267',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009221',
    true
  );

insert into public.tasks (
  id,
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  priority,
  status,
  origin,
  variant_id,
  dedupe_key
)
values
  (
    '00000000-0000-0000-0000-000000009291',
    'Open recovery task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009266',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'normal',
    'open',
    'recovery',
    null,
    't9_2_cancel:won:recovery'
  ),
  (
    '00000000-0000-0000-0000-000000009292',
    'Open restock task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009266',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'high',
    'open',
    'back_in_stock',
    '00000000-0000-0000-0000-000000009221',
    't9_2_cancel:won:back_in_stock'
  ),
  (
    '00000000-0000-0000-0000-000000009293',
    'Open manual task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009266',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'normal',
    'open',
    'manual',
    null,
    't9_2_cancel:won:manual'
  ),
  (
    '00000000-0000-0000-0000-000000009294',
    'Open cadence task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009266',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'normal',
    'open',
    'cadence',
    null,
    't9_2_cancel:won:cadence'
  ),
  (
    '00000000-0000-0000-0000-000000009295',
    'Done recovery task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009266',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'normal',
    'done',
    'recovery',
    null,
    't9_2_cancel:won:done_recovery'
  ),
  (
    '00000000-0000-0000-0000-000000009296',
    'Done restock task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009266',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'high',
    'done',
    'back_in_stock',
    '00000000-0000-0000-0000-000000009221',
    't9_2_cancel:won:done_back_in_stock'
  ),
  (
    '00000000-0000-0000-0000-000000009297',
    'Negotiation recovery task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009267',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'normal',
    'open',
    'recovery',
    null,
    't9_2_cancel:negotiation:recovery'
  ),
  (
    '00000000-0000-0000-0000-000000009298',
    'Negotiation restock task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009267',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'high',
    'open',
    'back_in_stock',
    '00000000-0000-0000-0000-000000009221',
    't9_2_cancel:negotiation:back_in_stock'
  );

update public.contacts
set stage_id = (
  select id
  from public.pipeline_stages
  where system_kind = 'won'
)
where id = '00000000-0000-0000-0000-000000009266';

select is(
  (
    select pg_catalog.count(*)::integer
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009266'
      and origin in (
        'recovery'::public.task_origin,
        'back_in_stock'::public.task_origin
      )
      and status = 'cancelled'::public.task_status
  ),
  2,
  'moving a lost contact to Won cancels open recovery and restock tasks'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.tasks
    where id in (
      '00000000-0000-0000-0000-000000009293',
      '00000000-0000-0000-0000-000000009294'
    )
      and status = 'open'::public.task_status
  ),
  2,
  'moving a lost contact to Won leaves other task origins open'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.tasks
    where id in (
      '00000000-0000-0000-0000-000000009295',
      '00000000-0000-0000-0000-000000009296'
    )
      and status = 'done'::public.task_status
  ),
  2,
  'moving a lost contact to Won leaves completed tasks done'
);

update public.contacts
set stage_id = (
  select id
  from public.pipeline_stages
  where system_kind = 'negotiating'
)
where id = '00000000-0000-0000-0000-000000009267';

select is(
  (
    select pg_catalog.count(*)::integer
    from public.tasks
    where contact_id = '00000000-0000-0000-0000-000000009267'
      and origin in (
        'recovery'::public.task_origin,
        'back_in_stock'::public.task_origin
      )
      and status = 'cancelled'::public.task_status
  ),
  2,
  'moving a lost contact to negotiating cancels recovery and restock tasks'
);

insert into public.contacts (
  id,
  name,
  phone_e164,
  stage_id,
  assignee_kind,
  assignee_user_id,
  model_interest_id,
  lost_reason_id,
  lost_at,
  lost_variant_id,
  lost_back_in_stock_alert
)
values
  (
    '00000000-0000-0000-0000-000000009268',
    'Restock Variant Sold Out',
    '+5511987659268',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009211',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009225',
    true
  ),
  (
    '00000000-0000-0000-0000-000000009269',
    'Restock Variant Still Available',
    '+5511987659269',
    (select id from public.pipeline_stages where system_kind = 'lost'),
    'user',
    '00000000-0000-0000-0000-000000009201',
    '00000000-0000-0000-0000-000000009212',
    (select id from public.lost_reasons where system_kind = 'unavailable'),
    '2030-01-01 12:00:00+00',
    '00000000-0000-0000-0000-000000009226',
    true
  );

insert into public.tasks (
  id,
  title,
  type,
  contact_id,
  assignee_id,
  due_at,
  priority,
  status,
  origin,
  variant_id,
  dedupe_key
)
values
  (
    '00000000-0000-0000-0000-000000009301',
    'Sold out variant task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009268',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'high',
    'open',
    'back_in_stock',
    '00000000-0000-0000-0000-000000009225',
    't9_2_sold_out:cancelled'
  ),
  (
    '00000000-0000-0000-0000-000000009302',
    'Still available variant task',
    'whatsapp',
    '00000000-0000-0000-0000-000000009269',
    '00000000-0000-0000-0000-000000009201',
    '2030-01-10 13:00:00+00',
    'high',
    'open',
    'back_in_stock',
    '00000000-0000-0000-0000-000000009226',
    't9_2_sold_out:still_positive'
  );

update public.product_variants
set quantity = 0
where id = '00000000-0000-0000-0000-000000009225';

select is(
  (
    select status::text
    from public.tasks
    where id = '00000000-0000-0000-0000-000000009301'
  ),
  'cancelled',
  'a restock draft is cancelled when the variant sells out'
);

update public.product_variants
set quantity = 4
where id = '00000000-0000-0000-0000-000000009226';

select is(
  (
    select status::text
    from public.tasks
    where id = '00000000-0000-0000-0000-000000009302'
  ),
  'open',
  'a restock draft remains open while the variant has positive stock'
);

select * from finish();
rollback;
