begin;

select plan(7);

insert into public.roles (key, name_pt, is_system)
values ('inventory_media_viewer', 'Leitura de mídia', false);

insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data)
values
  (
    '10000000-0000-4000-8000-000000000701',
    'inventory-reorder-manager@example.test',
    '{"role":"manager"}',
    '{"full_name":"Inventory Reorder Manager"}'
  ),
  (
    '10000000-0000-4000-8000-000000000702',
    'inventory-reorder-seller@example.test',
    '{"role":"inventory_media_viewer"}',
    '{"full_name":"Inventory Reorder Viewer"}'
  );

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '10000000-0000-4000-8000-000000000701',
    'role',
    'authenticated'
  )::text,
  true
);

insert into public.products (id, brand, model)
values
  (
    '10000000-0000-4000-8000-000000000801',
    'Reorder Zenthor',
    'Reorder ZTX'
  ),
  (
    '10000000-0000-4000-8000-000000000802',
    'Reorder Zenthor',
    'Reorder ZWS'
  );

insert into public.product_variants (id, product_id, color)
values
  (
    '10000000-0000-4000-8000-000000000811',
    '10000000-0000-4000-8000-000000000801',
    'Preta'
  ),
  (
    '10000000-0000-4000-8000-000000000812',
    '10000000-0000-4000-8000-000000000802',
    'Branca'
  );

insert into public.product_media (
  id,
  product_id,
  variant_id,
  storage_path,
  mime,
  kind,
  position
)
values
  (
    '10000000-0000-4000-8000-000000000821',
    '10000000-0000-4000-8000-000000000801',
    '10000000-0000-4000-8000-000000000811',
    'products/ztx/preta-1.png',
    'image/png',
    'image',
    0
  ),
  (
    '10000000-0000-4000-8000-000000000822',
    '10000000-0000-4000-8000-000000000801',
    '10000000-0000-4000-8000-000000000811',
    'products/ztx/preta-2.png',
    'image/png',
    'image',
    1
  ),
  (
    '10000000-0000-4000-8000-000000000823',
    '10000000-0000-4000-8000-000000000802',
    '10000000-0000-4000-8000-000000000812',
    'products/zws/branca-1.png',
    'image/png',
    'image',
    0
  ),
  (
    '10000000-0000-4000-8000-000000000824',
    '10000000-0000-4000-8000-000000000801',
    null,
    'products/ztx/general-1.png',
    'image/png',
    'image',
    0
  ),
  (
    '10000000-0000-4000-8000-000000000825',
    '10000000-0000-4000-8000-000000000801',
    null,
    'products/ztx/general-2.mp4',
    'video/mp4',
    'video',
    1
  );

select lives_ok(
  $$
    select public.reorder_product_media(
      '10000000-0000-4000-8000-000000000801',
      '10000000-0000-4000-8000-000000000811',
      array[
        '10000000-0000-4000-8000-000000000822',
        '10000000-0000-4000-8000-000000000821'
      ]::uuid[]
    )
  $$,
  'manager can reorder media for a product color'
);

select results_eq(
  $$
    select id, position
    from public.product_media
    where product_id = '10000000-0000-4000-8000-000000000801'
      and variant_id = '10000000-0000-4000-8000-000000000811'
    order by position
  $$,
  $$
    values
      (
        '10000000-0000-4000-8000-000000000822'::uuid,
        0::integer
      ),
      (
        '10000000-0000-4000-8000-000000000821'::uuid,
        1::integer
      )
  $$,
  'reorder updates all color photo positions'
);

select throws_ok(
  $$
    select public.reorder_product_media(
      '10000000-0000-4000-8000-000000000801',
      '10000000-0000-4000-8000-000000000811',
      array[
        '10000000-0000-4000-8000-000000000821',
        '10000000-0000-4000-8000-000000000823'
      ]::uuid[]
    )
  $$,
  '42501',
  'media does not belong to product variant',
  'reorder rejects media from another product'
);

select results_eq(
  $$
    select id, position
    from public.product_media
    where product_id = '10000000-0000-4000-8000-000000000801'
      and variant_id = '10000000-0000-4000-8000-000000000811'
    order by position
  $$,
  $$
    values
      (
        '10000000-0000-4000-8000-000000000822'::uuid,
        0::integer
      ),
      (
        '10000000-0000-4000-8000-000000000821'::uuid,
        1::integer
      )
  $$,
  'failed reorder leaves photo positions unchanged'
);

select lives_ok(
  $$
    select public.reorder_product_media(
      '10000000-0000-4000-8000-000000000801',
      null,
      array[
        '10000000-0000-4000-8000-000000000825',
        '10000000-0000-4000-8000-000000000824'
      ]::uuid[]
    )
  $$,
  'manager can reorder the general group with video and photo'
);

select results_eq(
  $$
    select id, position
    from public.product_media
    where product_id = '10000000-0000-4000-8000-000000000801'
      and variant_id is null
    order by position
  $$,
  $$
    values
      (
        '10000000-0000-4000-8000-000000000825'::uuid,
        0::integer
      ),
      (
        '10000000-0000-4000-8000-000000000824'::uuid,
        1::integer
      )
  $$,
  'reorder updates mixed general media positions'
);

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub',
    '10000000-0000-4000-8000-000000000702',
    'role',
    'authenticated'
  )::text,
  true
);

select throws_ok(
  $$
    select public.reorder_product_media(
      '10000000-0000-4000-8000-000000000801',
      '10000000-0000-4000-8000-000000000811',
      array[
        '10000000-0000-4000-8000-000000000822',
        '10000000-0000-4000-8000-000000000821'
      ]::uuid[]
    )
  $$,
  '42501',
  'inventory edit permission required',
  'profile without inventory.edit cannot reorder media'
);

select * from finish();
rollback;
