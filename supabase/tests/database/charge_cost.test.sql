begin;

select plan(6);

select has_column(
  'public',
  'products',
  'charge_cost_brl',
  'products has an approximate charge-cost column'
);

select lives_ok(
  $$
    insert into public.products (id, brand, model, charge_cost_brl)
    values (
      'a1190000-0000-4000-8000-000000000011',
      'Charge cost',
      'Nullable',
      null
    )
  $$,
  'charge cost may be null'
);

select lives_ok(
  $$
    update public.products
    set charge_cost_brl = 2.00
    where id = 'a1190000-0000-4000-8000-000000000011'
  $$,
  'charge-cost backfill does not interfere with product triggers'
);

select is(
  (
    select count(*)::integer
    from public.audit_log
    where table_name = 'products'
      and record_id = 'a1190000-0000-4000-8000-000000000011'
      and action = 'update'
  ),
  1,
  'charge-cost backfill is recorded by the audit trigger'
);

select lives_ok(
  $$
    insert into public.products (id, brand, model, charge_cost_brl)
    values (
      'a1190000-0000-4000-8000-000000000012',
      'Charge cost',
      'Zero',
      0.00
    )
  $$,
  'zero charge cost is accepted'
);

select throws_ok(
  $$
    insert into public.products (id, brand, model, charge_cost_brl)
    values (
      'a1190000-0000-4000-8000-000000000013',
      'Charge cost',
      'Negative',
      -0.01
    )
  $$,
  '23514',
  null,
  'negative charge cost is rejected'
);

select * from finish();

rollback;
