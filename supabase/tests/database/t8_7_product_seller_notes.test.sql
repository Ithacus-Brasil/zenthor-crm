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
values ('seller_notes_custom', 'Perfil Personalizado de Notas', false);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000008701',
    'seller-notes-admin@example.test',
    '{"role":"admin"}',
    '{}'
  ),
  (
    '00000000-0000-0000-0000-000000008702',
    'seller-notes-seller@example.test',
    '{"role":"seller"}',
    '{}'
  ),
  (
    '00000000-0000-0000-0000-000000008703',
    'seller-notes-manager@example.test',
    '{"role":"manager"}',
    '{}'
  ),
  (
    '00000000-0000-0000-0000-000000008704',
    'seller-notes-inactive@example.test',
    '{"role":"seller"}',
    '{}'
  ),
  (
    '00000000-0000-0000-0000-000000008705',
    'seller-notes-custom@example.test',
    '{"role":"seller_notes_custom"}',
    '{}'
  );

update public.profiles
set active = false
where id = '00000000-0000-0000-0000-000000008704';

insert into public.products (id, brand, model, price)
values
  (
    '00000000-0000-0000-0000-000000008711',
    'Fixture',
    'Seller notes model',
    100
  ),
  (
    '00000000-0000-0000-0000-000000008712',
    'Fixture',
    'Second seller notes model',
    100
  );

select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008701","role":"authenticated"}',
  true
);
set local role authenticated;

select public.save_product_seller_notes(
  '[{"product_id":"00000000-0000-0000-0000-000000008711","notes":"Boa autonomia"}]'::jsonb
);
select is(
  (
    select notes
    from public.product_seller_notes
    where product_id = '00000000-0000-0000-0000-000000008711'
  ),
  'Boa autonomia',
  'the RPC inserts seller notes'
);

select public.save_product_seller_notes(
  '[{"product_id":"00000000-0000-0000-0000-000000008711","notes":"Autonomia ampliada"}]'::jsonb
);

select is(
  (
    select notes
    from public.product_seller_notes
    where product_id = '00000000-0000-0000-0000-000000008711'
  ),
  'Autonomia ampliada',
  'the RPC upserts seller notes'
);
select is(
  (
    select updated_by
    from public.product_seller_notes
    where product_id = '00000000-0000-0000-0000-000000008711'
  ),
  '00000000-0000-0000-0000-000000008701'::uuid,
  'the RPC records the authenticated updater'
);

select public.save_product_seller_notes(
  '[{"product_id":"00000000-0000-0000-0000-000000008712","notes":"Outro diferencial"}]'::jsonb
);
select public.save_product_seller_notes(
  '[{"product_id":"00000000-0000-0000-0000-000000008711","notes":"Autonomia ampliada"}]'::jsonb
);
select is(
  (
    select notes
    from public.product_seller_notes
    where product_id = '00000000-0000-0000-0000-000000008712'
  ),
  'Outro diferencial',
  'a partial save leaves other product notes unchanged'
);

select public.save_product_seller_notes(
  pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object(
      'product_id',
      '00000000-0000-0000-0000-000000008711',
      'notes',
      E' \t Autonomia ampliada \r\n'
    )
  )
);
select is(
  (
    select notes
    from public.product_seller_notes
    where product_id = '00000000-0000-0000-0000-000000008711'
  ),
  'Autonomia ampliada',
  'the RPC trims surrounding whitespace before storing notes'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008702","role":"authenticated"}',
  true
);

select is(
  (select pg_catalog.count(*)::integer from public.product_seller_notes),
  2,
  'active sellers can read seller notes'
);
select public.save_product_seller_notes(
  '[{"product_id":"00000000-0000-0000-0000-000000008711","notes":"Nota do vendedor"}]'::jsonb
);
select is(
  (
    select notes
    from public.product_seller_notes
    where product_id = '00000000-0000-0000-0000-000000008711'
  ),
  'Nota do vendedor',
  'active sellers can save seller notes'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008703","role":"authenticated"}',
  true
);
select is(
  (select pg_catalog.count(*)::integer from public.product_seller_notes),
  2,
  'active managers can read seller notes'
);
select public.save_product_seller_notes(
  '[{"product_id":"00000000-0000-0000-0000-000000008712","notes":"Nota do gestor"}]'::jsonb
);
select is(
  (
    select notes
    from public.product_seller_notes
    where product_id = '00000000-0000-0000-0000-000000008712'
  ),
  'Nota do gestor',
  'active managers can save seller notes'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008705","role":"authenticated"}',
  true
);
select is(
  (select pg_catalog.count(*)::integer from public.product_seller_notes),
  2,
  'active custom roles can read seller notes'
);
select public.save_product_seller_notes(
  '[{"product_id":"00000000-0000-0000-0000-000000008711","notes":"Nota personalizada"}]'::jsonb
);
select is(
  (
    select notes
    from public.product_seller_notes
    where product_id = '00000000-0000-0000-0000-000000008711'
  ),
  'Nota personalizada',
  'active custom roles can save seller notes'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008704","role":"authenticated"}',
  true
);
select is(
  (select pg_catalog.count(*)::integer from public.product_seller_notes),
  0,
  'inactive users cannot read seller notes'
);
select ok(
  pg_temp.sqlstate_is(
    $$select public.save_product_seller_notes(
      '[{"product_id":"00000000-0000-0000-0000-000000008711","notes":"No permission"}]'::jsonb
    )$$,
    '42501'
  ),
  'inactive users cannot save seller notes'
);

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000008701","role":"authenticated"}',
  true
);

select public.save_product_seller_notes(
  pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object(
      'product_id',
      '00000000-0000-0000-0000-000000008711',
      'notes',
      E'\n\n\t'
    )
  )
);
select is(
  (
    select pg_catalog.count(*)::integer
    from public.product_seller_notes
    where product_id = '00000000-0000-0000-0000-000000008711'
  ),
  0,
  'newline and tab-only notes delete the row'
);

select ok(
  pg_temp.sqlstate_is(
    $$select public.save_product_seller_notes(
      '[{"product_id":"00000000-0000-0000-0000-000000008799","notes":"Unknown"}]'::jsonb
    )$$,
    '22023'
  ),
  'the RPC rejects unknown products'
);
select ok(
  pg_temp.sqlstate_is(
    $$select public.save_product_seller_notes(
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'product_id',
          '00000000-0000-0000-0000-000000008711',
          'notes',
          pg_catalog.repeat('x', 1501)
        )
      )
    )$$,
    '22023'
  ),
  'the RPC rejects notes over 1500 characters'
);

reset role;
select ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.save_product_seller_notes(jsonb)',
    'EXECUTE'
  ),
  'anon cannot execute the seller-notes RPC'
);

select * from finish();
rollback;
