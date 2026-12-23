begin;

select plan(34);

insert into public.roles (key, name_pt, is_system)
values
  ('stock_clerk', 'Estoquista', false),
  ('inventory_viewer', 'Leitura de estoque', false);

insert into public.role_permissions (role_key, permission_key)
values ('stock_clerk', 'inventory.edit');

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '00000000-0000-0000-0000-000000000301',
    'inventory-seller@example.test',
    '{"role":"inventory_viewer"}',
    '{"full_name":"Inventory Viewer"}'
  ),
  (
    '00000000-0000-0000-0000-000000000302',
    'inventory-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Inventory Manager"}'
  ),
  (
    '00000000-0000-0000-0000-000000000304',
    'inventory-stock-clerk@example.test',
    '{"role":"stock_clerk"}',
    '{"full_name":"Inventory Stock Clerk"}'
  );

set local role authenticated;

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000302',
    'role',
    'authenticated'
  )::text,
  true
);
select set_config('app.stock_reason', '', true);

select lives_ok(
  $$
    insert into public.products (
      id,
      brand,
      model,
      version,
      price
    )
    values (
      '00000000-0000-0000-0000-000000000401',
      'Zenthor',
      'ZTX',
      'Premium',
      1000
    )
  $$,
  'manager can create a product with a price'
);

select lives_ok(
  $$
    insert into public.product_variants (
      id,
      product_id,
      color,
      color_hex,
      quantity
    )
    values (
      '00000000-0000-0000-0000-000000000501',
      '00000000-0000-0000-0000-000000000401',
      'Branco',
      '#ffffff',
      5
    )
  $$,
  'manager can create a variant with stock'
);

select results_eq(
  $$
    select
      variant_id,
      "before",
      "after",
      delta,
      reason::text,
      actor_id
    from public.stock_movements
    where variant_id = '00000000-0000-0000-0000-000000000501'
    order by id
  $$,
  $$
    values (
      '00000000-0000-0000-0000-000000000501'::uuid,
      0::integer,
      5::integer,
      5::integer,
      'initial'::text,
      '00000000-0000-0000-0000-000000000302'::uuid
    )
  $$,
  'variant insert records one initial movement'
);

select lives_ok(
  $$
    update public.product_variants
    set quantity = 5
    where id = '00000000-0000-0000-0000-000000000501'
  $$,
  'manager can submit an unchanged quantity'
);
select is(
  (
    select count(*)::integer
    from public.stock_movements
    where variant_id = '00000000-0000-0000-0000-000000000501'
  ),
  1,
  'unchanged quantity does not add a movement'
);

select lives_ok(
  $$
    update public.product_variants
    set quantity = 3
    where id = '00000000-0000-0000-0000-000000000501'
  $$,
  'manager can reduce stock'
);
select results_eq(
  $$
    select "before", "after", delta, reason::text, actor_id
    from public.stock_movements
    where variant_id = '00000000-0000-0000-0000-000000000501'
      and reason = 'manual'
    order by id
  $$,
  $$
    values (
      5::integer,
      3::integer,
      (-2)::integer,
      'manual'::text,
      '00000000-0000-0000-0000-000000000302'::uuid
    )
  $$,
  'manual stock update records its delta and actor'
);

select set_config('app.stock_reason', 'sale', true);
select lives_ok(
  $$
    update public.product_variants
    set quantity = 1
    where id = '00000000-0000-0000-0000-000000000501'
  $$,
  'manager can record a sale stock change'
);
select is(
  (
    select reason::text
    from public.stock_movements
    where variant_id = '00000000-0000-0000-0000-000000000501'
    order by id desc
    limit 1
  ),
  'sale',
  'stock reason GUC tags the movement as a sale'
);

select set_config('app.stock_reason', '', true);
select lives_ok(
  $$
    update public.product_variants
    set quantity = 0
    where id = '00000000-0000-0000-0000-000000000501'
  $$,
  'manager can sell the final unit'
);
select lives_ok(
  $$
    update public.product_variants
    set quantity = 2
    where id = '00000000-0000-0000-0000-000000000501'
  $$,
  'manager can restock a variant'
);

reset role;

select is(
  (
    select count(*)::integer
    from public.jobs
    where type = 'inventory.back_in_stock'
  ),
  1,
  'zero-to-positive stock creates one restock job'
);
select is(
  (
    select payload
    from public.jobs
    where type = 'inventory.back_in_stock'
  ),
  pg_catalog.jsonb_build_object(
    'variant_id',
    '00000000-0000-0000-0000-000000000501',
    'product_id',
    '00000000-0000-0000-0000-000000000401'
  ),
  'restock job contains its variant and product ids'
);

set local role authenticated;

select lives_ok(
  $$
    insert into public.products (id, brand, model)
    values (
      '00000000-0000-0000-0000-000000000402',
      'Zenthor',
      'ZWS'
    )
  $$,
  'manager can create another product'
);
select lives_ok(
  $$
    insert into public.product_variants (id, product_id, color)
    values (
      '00000000-0000-0000-0000-000000000502',
      '00000000-0000-0000-0000-000000000402',
      'Prata'
    )
  $$,
  'manager can create a zero-stock variant'
);
select is(
  (
    select count(*)::integer
    from public.stock_movements
    where variant_id = '00000000-0000-0000-0000-000000000502'
  ),
  0,
  'zero-stock variant insert does not add a movement'
);

select lives_ok(
  $$
    insert into public.product_media (
      id,
      product_id,
      storage_path,
      mime,
      kind
    )
    values (
      '00000000-0000-0000-0000-000000000601',
      '00000000-0000-0000-0000-000000000402',
      'inventory/models/zws/front.jpg',
      'image/jpeg',
      'image'
    )
  $$,
  'manager can add model-level media'
);
select throws_ok(
  $$
    insert into public.product_media (
      product_id,
      variant_id,
      storage_path,
      mime,
      kind
    )
    values (
      '00000000-0000-0000-0000-000000000401',
      '00000000-0000-0000-0000-000000000502',
      'inventory/models/ztx/wrong-variant.jpg',
      'image/jpeg',
      'image'
    )
  $$,
  '23503',
  'insert or update on table "product_media" violates foreign key constraint "product_media_variant_product_fkey"',
  'media variant must belong to the same product'
);
select throws_ok(
  $$
    update public.product_variants
    set quantity = -1
    where id = '00000000-0000-0000-0000-000000000501'
  $$,
  '23514',
  'new row for relation "product_variants" violates check constraint "product_variants_quantity_nonnegative"',
  'negative inventory is rejected'
);
select throws_ok(
  $$
    insert into public.product_variants (product_id, color)
    values (
      '00000000-0000-0000-0000-000000000401',
      'branco'
    )
  $$,
  '23505',
  'duplicate key value violates unique constraint "product_variants_product_color_lower_unique"',
  'variant colors are unique regardless of case'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000301',
    'role',
    'authenticated'
  )::text,
  true
);

select is(
  (select count(*)::integer from public.products),
  2,
  'profiles without inventory.edit can read products'
);
select throws_ok(
  $$
    insert into public.products (brand, model)
    values ('Seller', 'Forbidden')
  $$,
  '42501',
  'new row violates row-level security policy for table "products"',
  'profiles without inventory.edit cannot insert a product'
);
select lives_ok(
  $$
    update public.products
    set price = 9999
    where id = '00000000-0000-0000-0000-000000000401'
  $$,
  'profile without inventory.edit cannot update a product price'
);
select is(
  (
    select price
    from public.products
    where id = '00000000-0000-0000-0000-000000000401'
  ),
  1000::numeric,
  'profile without inventory.edit cannot change the product price'
);
select lives_ok(
  $$
    update public.product_variants
    set quantity = 99
    where id = '00000000-0000-0000-0000-000000000501'
  $$,
  'profile without inventory.edit cannot update stock'
);
select is(
  (
    select quantity
    from public.product_variants
    where id = '00000000-0000-0000-0000-000000000501'
  ),
  2,
  'profile without inventory.edit cannot change the variant quantity'
);
select is(
  (select count(*)::integer from public.stock_movements),
  0,
  'profile without inventory.edit cannot read stock movements'
);
select throws_ok(
  $$select * from public.jobs$$,
  '42501',
  'permission denied for table jobs',
  'authenticated users cannot select jobs'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '00000000-0000-0000-0000-000000000304',
    'role',
    'authenticated'
  )::text,
  true
);

select lives_ok(
  $$
    update public.products
    set description = 'Updated by stock clerk'
    where id = '00000000-0000-0000-0000-000000000401'
  $$,
  'stock clerk can update non-price product fields'
);
select is(
  (
    select description
    from public.products
    where id = '00000000-0000-0000-0000-000000000401'
  ),
  'Updated by stock clerk',
  'stock clerk description update is saved'
);
select throws_ok(
  $$
    update public.products
    set price = 1100
    where id = '00000000-0000-0000-0000-000000000401'
  $$,
  '42501',
  'Changing product prices requires prices.edit',
  'stock clerk cannot change product price'
);
select is(
  (
    select price
    from public.products
    where id = '00000000-0000-0000-0000-000000000401'
  ),
  1000::numeric,
  'stock clerk price update leaves price unchanged'
);
select throws_ok(
  $$
    insert into public.products (brand, model, price)
    values ('Stock clerk', 'Restricted price', 500)
  $$,
  '42501',
  'Changing product prices requires prices.edit',
  'stock clerk cannot insert a product with a price'
);

set local role anon;

select throws_ok(
  $$select * from public.products$$,
  '42501',
  'permission denied for table products',
  'anonymous users cannot read products'
);

select * from finish();

rollback;
