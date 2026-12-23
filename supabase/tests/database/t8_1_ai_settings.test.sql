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

insert into public.roles (key, name_pt, is_system)
values ('t8_custom', 'Perfil Personalizado T8', false);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000008001',
    't8-ai-admin@example.test',
    '{"role":"admin"}',
    '{"full_name":"T8 AI Admin"}'
  ),
  (
    '00000000-0000-0000-0000-000000008002',
    't8-ai-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"T8 AI Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000008003',
    't8-ai-seller@example.test',
    '{"role":"seller"}',
    '{"full_name":"T8 AI Seller"}'
  ),
  (
    '00000000-0000-0000-0000-000000008004',
    't8-ai-inactive@example.test',
    '{"role":"seller"}',
    '{"full_name":"T8 AI Inactive"}'
  ),
  (
    '00000000-0000-0000-0000-000000008005',
    't8-ai-custom@example.test',
    '{"role":"t8_custom"}',
    '{"full_name":"T8 AI Custom"}'
  );

update public.profiles
set active = false
where id = '00000000-0000-0000-0000-000000008004';

select is(
  (select enabled from public.ai_settings where id = 1),
  false,
  'AI is off by default'
);

select is(
  (select store_offering from public.ai_settings where id = 1),
  'motos elétricas',
  'store offering defaults to electric motorcycles'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings set store_offering = '   ' where id = 1$$,
    '23514'
  ),
  'store offering cannot be blank'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings
      set store_offering = pg_catalog.repeat('x', 81)
      where id = 1$$,
    '23514'
  ),
  'store offering is limited to 80 characters'
);

select is(
  (select can_state_prices from public.ai_settings where id = 1),
  false,
  'price disclosure is off by default'
);

select is(
  (
    select payment_methods
    from public.ai_settings
    where id = 1
  ),
  array[
    'credit_card'::public.sale_payment_method,
    'pix'::public.sale_payment_method,
    'cash'::public.sale_payment_method,
    'down_payment_card'::public.sale_payment_method
  ],
  'all four payment methods are enabled by default'
);

select is(
  (select visit_cities from public.ai_settings where id = 1),
  array['Goiânia']::text[],
  'Goiânia is the only default visit city'
);

select is(
  (select handoff_alert_minutes from public.ai_settings where id = 1),
  10,
  'handoff response alerts default to ten minutes'
);

select is(
  (select workshop_user_id from public.ai_settings where id = 1),
  null::uuid,
  'workshop responsibility is unassigned by default'
);

select is(
  (
    select payment_condition
    from public.ai_settings
    where id = 1
  ),
  'Entrada e o restante parcelado no cartão de crédito. Não trabalhamos com financiamento.',
  'the payment condition uses the specified seed'
);

select is(
  (
    select pg_catalog.array_agg(question order by position)
    from public.ai_faqs
  ),
  array[
    'Qual é a garantia?',
    'Vocês têm oficina própria?',
    'Posso fazer um test ride?',
    'Vocês entregam?',
    'Tem catálogo?'
  ]::text[],
  'the five specified FAQ questions are seeded in order'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.ai_faqs
    where not enabled and answer = ''
  ),
  5,
  'seeded FAQs are disabled and have no invented answers'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings
      set visit_cities = pg_catalog.array_fill('Goiânia'::text, array[31])
      where id = 1$$,
    '23514'
  ),
  'the visit city list is limited to 30 entries'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings set visit_cities = array['   ']::text[] where id = 1$$,
    '23514'
  ),
  'visit city names must remain nonblank after trimming'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_faqs set enabled = true where position = 1$$,
    '23514'
  ),
  'a FAQ cannot be enabled without an answer'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008003","role":"authenticated"}',
  true
);

select is(
  (select pg_catalog.count(*)::integer from public.ai_settings),
  1,
  'seller can read AI settings with ai.configure'
);

select is(
  (select pg_catalog.count(*)::integer from public.ai_faqs),
  5,
  'seller can read AI FAQs with ai.configure'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings set updated_at = pg_catalog.now() where id = 1$$,
    '42501'
  ),
  'seller cannot directly update protected AI settings columns'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.save_ai_faqs('{}'::jsonb)$$,
    '22023'
  ),
  'seller with ai.configure reaches FAQ validation'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.set_round_robin_pool(
      array[
        '00000000-0000-0000-0000-000000008003'::uuid,
        '00000000-0000-0000-0000-000000008003'::uuid
      ]
    )$$,
    '22023'
  ),
  'seller with ai.configure reaches round-robin pool validation'
);

select is(
  (select enabled from public.ai_settings where id = 1),
  false,
  'seller can read AI settings without changing protected columns'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008002","role":"authenticated"}',
  true
);

select is(
  (select pg_catalog.count(*)::integer from public.ai_settings),
  0,
  'manager cannot read AI settings'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.save_ai_faqs('[]'::jsonb)$$,
    '42501'
  ),
  'manager cannot execute AI configuration RPCs'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008001","role":"authenticated"}',
  true
);

select is(
  (select pg_catalog.count(*)::integer from public.ai_settings),
  1,
  'admin can read AI settings'
);

select lives_ok(
  $$update public.ai_settings set enabled = true where id = 1$$,
  'admin can update AI settings'
);

select is(
  (
    select updated_by
    from public.ai_settings
    where id = 1
  ),
  '00000000-0000-0000-0000-000000008001'::uuid,
  'AI settings record the authenticated admin'
);

select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_faqs',
    'INSERT'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_faqs',
    'UPDATE'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_faqs',
    'DELETE'
  ),
  'authenticated users cannot write FAQs directly'
);

select ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.round_robin_state',
    'SELECT'
  ),
  'round_robin_state is not readable by authenticated users'
);

select ok(
  pg_temp.sqlstate_is(
    $$select * from public.round_robin_state$$,
    '42501'
  ),
  'authenticated users cannot query round_robin_state'
);

select public.save_ai_faqs(
  pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object(
      'id',
      (select id from public.ai_faqs where question = 'Qual é a garantia?'),
      'question',
      'Pergunta atualizada',
      'answer',
      'Resposta informada pela loja.',
      'enabled',
      true
    ),
    pg_catalog.jsonb_build_object(
      'id',
      null,
      'question',
      'Nova pergunta',
      'answer',
      '',
      'enabled',
      false
    )
  )
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.ai_faqs
  ),
  2,
  'save_ai_faqs replaces FAQs not present in the list'
);

select is(
  (
    select position
    from public.ai_faqs
    where question = 'Nova pergunta'
  ),
  2,
  'save_ai_faqs assigns display positions'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.save_ai_faqs(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'id',
          null,
          'question',
          'Sem resposta',
          'answer',
          '   ',
          'enabled',
          true
        )
      )
    )$$,
    '22023'
  ),
  'save_ai_faqs rejects enabled FAQs without an answer'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.save_ai_faqs(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id',
            null,
            'question',
            'Pergunta ' || entry.number,
            'answer',
            '',
            'enabled',
            false
          )
          order by entry.number
        )
        from pg_catalog.generate_series(1, 41) as entry(number)
      )
    )$$,
    '22023'
  ),
  'save_ai_faqs limits the list to 40 rows'
);

reset role;
alter table public.profiles disable trigger profiles_set_updated_at;
update public.profiles
set updated_at = '2000-01-01 00:00:00+00'::timestamptz
where id = '00000000-0000-0000-0000-000000008001';
alter table public.profiles enable trigger profiles_set_updated_at;
set local role authenticated;

select lives_ok(
  $$select public.set_round_robin_pool(
    array[
      '00000000-0000-0000-0000-000000008003'::uuid,
      '00000000-0000-0000-0000-000000008002'::uuid
    ]
  )$$,
  'round-robin pool accepts a valid ordered user list'
);

select is(
  (
    select updated_at
    from public.profiles
    where id = '00000000-0000-0000-0000-000000008001'
  ),
  '2000-01-01 00:00:00+00'::timestamptz,
  'round-robin leaves an unchanged profile updated_at untouched'
);

select is(
  (
    select rr_order
    from public.profiles
    where id = '00000000-0000-0000-0000-000000008003'
  ),
  1,
  'round-robin order follows the submitted user list'
);

select is(
  (
    select rr_order
    from public.profiles
    where id = '00000000-0000-0000-0000-000000008002'
  ),
  2,
  'round-robin order assigns the next index'
);

select is(
  (
    select rr_enabled
    from public.profiles
    where id = '00000000-0000-0000-0000-000000008001'
  ),
  false,
  'users outside the round-robin pool are disabled'
);

select is(
  (
    select rr_order
    from public.profiles
    where id = '00000000-0000-0000-0000-000000008001'
  ),
  null::integer,
  'users outside the pool have no order'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.set_round_robin_pool(
      array[
        '00000000-0000-0000-0000-000000008003'::uuid,
        '00000000-0000-0000-0000-000000008003'::uuid
      ]
    )$$,
    '22023'
  ),
  'round-robin pool rejects duplicate users'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.set_round_robin_pool(
      array['00000000-0000-0000-0000-000000008004'::uuid]
    )$$,
    '22023'
  ),
  'round-robin pool rejects inactive users'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.set_round_robin_pool(
      array['00000000-0000-0000-0000-000000008099'::uuid]
    )$$,
    '22023'
  ),
  'round-robin pool rejects unknown users'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.set_round_robin_pool(array[]::uuid[])$$,
    '22023'
  ),
  'round-robin pool cannot be empty'
);

select lives_ok(
  $$select public.set_round_robin_pool(
    array['00000000-0000-0000-0000-000000008005'::uuid]
  )$$,
  'round-robin pool accepts an active custom-role user'
);
select is(
  (
    select rr_order
    from public.profiles
    where id = '00000000-0000-0000-0000-000000008005'
  ),
  1,
  'custom-role users can be assigned to round-robin'
);

select ok(
  (
    select pg_catalog.count(*) >= 3
    from public.audit_log
    where table_name in ('ai_settings', 'ai_faqs')
      and actor_id = '00000000-0000-0000-0000-000000008001'
  ),
  'AI settings and FAQs write audit rows'
);

reset role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

update public.ai_settings
set workshop_user_id = '00000000-0000-0000-0000-000000008001'
where id = 1;

update public.profiles
set active = false
where id = '00000000-0000-0000-0000-000000008001';

select lives_ok(
  $$update public.ai_settings
    set workshop_user_id = '00000000-0000-0000-0000-000000008001',
        handoff_alert_minutes = handoff_alert_minutes + 1
    where id = 1$$,
  'saving alert minutes succeeds when the unchanged workshop user is inactive'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings
      set workshop_user_id = '00000000-0000-0000-0000-000000008004'
      where id = 1$$,
    '23514'
  ),
  'a different inactive workshop user is rejected'
);

select * from finish();
rollback;
