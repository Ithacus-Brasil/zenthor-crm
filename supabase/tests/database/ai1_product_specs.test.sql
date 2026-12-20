begin;

select plan(11);

select has_column(
  'public',
  'products',
  'max_load_kg',
  'products has a maximum-load column'
);
select has_column(
  'public',
  'products',
  'ip_rating',
  'products has an IP-rating column'
);
select has_column(
  'public',
  'products',
  'has_bluetooth',
  'products has a nullable Bluetooth column'
);
select has_column(
  'public',
  'products',
  'accepts_financing',
  'products has a financing column'
);
select has_column(
  'public',
  'products',
  'features',
  'products has a features column'
);

insert into public.products (id, brand, model)
values (
  'a1190000-0000-4000-8000-000000000001',
  'AI1',
  'Defaults'
);

select results_eq(
  $$
    select
      max_load_kg,
      ip_rating,
      has_bluetooth,
      accepts_financing,
      features
    from public.products
    where id = 'a1190000-0000-4000-8000-000000000001'
  $$,
  $$
    values (
      null::integer,
      null::text,
      null::boolean,
      false,
      '{}'::text[]
    )
  $$,
  'specification defaults preserve unknown values and disable financing'
);

select lives_ok(
  $$
    insert into public.products (
      id,
      brand,
      model,
      max_load_kg,
      ip_rating,
      has_bluetooth
    )
    values (
      'a1190000-0000-4000-8000-000000000002',
      'AI1',
      'Valid boundaries',
      1,
      '12345678901234567890',
      false
    )
  $$,
  'positive load and a 20-character IP rating are accepted'
);

select throws_ok(
  $$
    insert into public.products (id, brand, model, max_load_kg)
    values (
      'a1190000-0000-4000-8000-000000000003',
      'AI1',
      'Invalid load',
      0
    )
  $$,
  '23514',
  null,
  'zero maximum load is rejected'
);

select throws_ok(
  $$
    insert into public.products (id, brand, model, ip_rating)
    values (
      'a1190000-0000-4000-8000-000000000004',
      'AI1',
      'Blank IP',
      ''
    )
  $$,
  '23514',
  null,
  'empty IP rating is rejected'
);

select throws_ok(
  $$
    insert into public.products (id, brand, model, ip_rating)
    values (
      'a1190000-0000-4000-8000-000000000005',
      'AI1',
      'Whitespace IP',
      '   '
    )
  $$,
  '23514',
  null,
  'whitespace-only IP rating is rejected'
);

select throws_ok(
  $$
    insert into public.products (id, brand, model, ip_rating)
    values (
      'a1190000-0000-4000-8000-000000000006',
      'AI1',
      'Long IP',
      '123456789012345678901'
    )
  $$,
  '23514',
  null,
  'IP rating longer than 20 characters is rejected'
);

select * from finish();

rollback;
