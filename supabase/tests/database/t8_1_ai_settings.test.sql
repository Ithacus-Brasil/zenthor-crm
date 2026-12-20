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
  (select can_state_prices from public.ai_settings where id = 1),
  false,
  'price disclosure is off by default'
);

select is(
  (select tone_formality::text from public.ai_settings where id = 1),
  'casual',
  'casual tone is the default'
);

select is(
  (select max_message_chars from public.ai_settings where id = 1),
  300,
  'the default message limit is 300 characters'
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
    select other_city_instructions
    from public.ai_settings
    where id = 1
  ),
  'Não insistir em visita à loja. Enviar fotos, vídeos e catálogo e passar para um vendedor combinar a entrega.',
  'the other-city instructions use the specified seed'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.ai_rules
    where kind = 'never'
  ),
  4,
  'four never rules are seeded'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.ai_rules
    where kind = 'conduct'
  ),
  5,
  'five conduct rules are seeded'
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.ai_rules
    where system_key is not null
  ),
  2,
  'two conduct rules are system-locked'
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
    $$update public.ai_settings set max_message_chars = 79 where id = 1$$,
    '23514'
  ),
  'message length is constrained to at least 80'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings set instructions = pg_catalog.repeat('x', 4001) where id = 1$$,
    '23514'
  ),
  'general instructions are limited to 4000 characters'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings
      set qualification_fields = pg_catalog.jsonb_set(
        qualification_fields,
        '{0,enabled}',
        'false'::jsonb
      )
      where id = 1$$,
    '23514'
  ),
  'name cannot be disabled'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings
      set qualification_fields = pg_catalog.jsonb_set(
        qualification_fields,
        '{2,required}',
        'false'::jsonb
      )
      where id = 1$$,
    '23514'
  ),
  'model interest remains required'
);

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_settings
      set qualification_fields = '[{"key":"name","enabled":true,"required":true},{"key":"city","enabled":true,"required":true},{"key":"name","enabled":true,"required":true},{"key":"payment_method","enabled":true,"required":false},{"key":"purchase_timeframe","enabled":true,"required":false},{"key":"usage","enabled":false,"required":false}]'::jsonb
      where id = 1$$,
    '23514'
  ),
  'qualification fields must use the fixed ordered key set'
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

select ok(
  pg_temp.sqlstate_is(
    $$update public.ai_rules set text = 'Regra alterada' where system_key = 'stock_only'$$,
    '23514'
  ),
  'system rule text cannot be changed'
);

select ok(
  pg_temp.sqlstate_is(
    $$delete from public.ai_rules where system_key = 'typing_delay'$$,
    '23514'
  ),
  'system rules cannot be deleted'
);

select lives_ok(
  $$update public.ai_rules set position = 100 where system_key = 'stock_only'$$,
  'system rules can be reordered'
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008003","role":"authenticated"}',
  true
);

select is(
  (select pg_catalog.count(*)::integer from public.ai_settings),
  0,
  'seller cannot read AI settings'
);

select is(
  (select pg_catalog.count(*)::integer from public.ai_rules),
  0,
  'seller cannot read AI rules'
);

select is(
  (select pg_catalog.count(*)::integer from public.ai_faqs),
  0,
  'seller cannot read AI FAQs'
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
    $$select public.save_ai_rules('[]'::jsonb)$$,
    '42501'
  ),
  'seller cannot execute save_ai_rules'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.save_ai_faqs('[]'::jsonb)$$,
    '42501'
  ),
  'seller cannot execute save_ai_faqs'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.set_round_robin_pool(array['00000000-0000-0000-0000-000000008003'::uuid])$$,
    '42501'
  ),
  'seller cannot execute set_round_robin_pool'
);

select is(
  (select enabled from public.ai_settings where id = 1),
  null::boolean,
  'seller updates cannot reveal or change the singleton row'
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
    'public.ai_rules',
    'INSERT'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_rules',
    'UPDATE'
  )
  and not pg_catalog.has_table_privilege(
    'authenticated',
    'public.ai_rules',
    'DELETE'
  )
  and not pg_catalog.has_table_privilege(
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
  'authenticated users cannot write rules or FAQs directly'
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

select public.save_ai_rules(
  pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object(
      'id',
      (
        select id
        from public.ai_rules
        where text = 'Falar em financiamento. O pagamento é com entrada e parcelamento no cartão.'
          and system_key is null
      ),
      'kind',
      'never',
      'text',
      'Regra atualizada',
      'enabled',
      false
    ),
    pg_catalog.jsonb_build_object(
      'id',
      null,
      'kind',
      'never',
      'text',
      'Nova proibição',
      'enabled',
      true
    ),
    pg_catalog.jsonb_build_object(
      'id',
      (select id from public.ai_rules where system_key = 'stock_only'),
      'kind',
      'conduct',
      'text',
      'Nunca oferecer modelo ou cor sem estoque',
      'enabled',
      true
    ),
    pg_catalog.jsonb_build_object(
      'id',
      (select id from public.ai_rules where system_key = 'typing_delay'),
      'kind',
      'conduct',
      'text',
      'Esperar alguns segundos e mostrar "digitando..." antes de responder',
      'enabled',
      true
    )
  )
);

select is(
  (
    select pg_catalog.count(*)::integer
    from public.ai_rules
    where kind = 'never'
      and system_key is null
  ),
  2,
  'save_ai_rules replaces editable rules'
);

select is(
  (
    select position
    from public.ai_rules
    where text = 'Nova proibição'
  ),
  2,
  'save_ai_rules assigns positions in display order per kind'
);

select is(
  (
    select position
    from public.ai_rules
    where system_key = 'stock_only'
  ),
  1,
  'save_ai_rules can reposition a system rule'
);

select is(
  (
    select updated_by
    from public.ai_settings
    where id = 1
  ),
  '00000000-0000-0000-0000-000000008001'::uuid,
  'save_ai_rules touches ai_settings and records updated_by'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.save_ai_rules(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'id',
          (select id from public.ai_rules where system_key = 'stock_only'),
          'kind',
          'conduct',
          'text',
          'Estoque inventado',
          'enabled',
          true
        )
      )
    )$$,
    '23514'
  ),
  'save_ai_rules rejects changes to locked system rules'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.save_ai_rules(
      (
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id',
            null,
            'kind',
            'never',
            'text',
            'Regra ' || entry.number,
            'enabled',
            true
          )
          order by entry.number
        )
        from pg_catalog.generate_series(1, 31) as entry(number)
      )
    )$$,
    '22023'
  ),
  'save_ai_rules limits editable rules to 30 per kind'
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

select ok(
  (
    select pg_catalog.count(*) >= 3
    from public.audit_log
    where table_name in ('ai_settings', 'ai_rules', 'ai_faqs')
      and actor_id = '00000000-0000-0000-0000-000000008001'
  ),
  'AI settings, rules, and FAQs write audit rows'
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
