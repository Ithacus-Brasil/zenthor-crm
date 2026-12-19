-- Initial real catalog for staging (AI rework, spec section 10).
-- Not demo data: launch-day copy-catalog moves it to production.
-- Idempotent: re-running updates specs, adds missing colours and fills
-- empty FAQ answers; it never touches price, stock, photos, active or position.
begin;

do $$
begin
  if public.current_deployment_environment() <> 'staging' then
    raise exception 'initial-catalog.sql runs only on staging (got %)',
      public.current_deployment_environment();
  end if;
end;
$$;

with catalog (model, capacity_ah, range_km, has_bluetooth, offset_position) as (
  values
    ('ZTR', 30.0, 70, false, 1),
    ('ZTX', 40.0, 80, true, 2),
    ('ZWS', 40.0, 80, true, 3)
),
base as (
  select coalesce(max(position), 0) as max_position from public.products
)
insert into public.products (
  brand, model, version, battery_voltage_v, battery_capacity_ah, battery_type,
  range_km, max_load_kg, ip_rating, charge_time, has_bluetooth,
  accepts_financing, wheel_size, dashboard, features, included_items,
  active, position
)
select
  'Zenthor', catalog.model, null, 72.0, catalog.capacity_ah, 'Lítio',
  catalog.range_km, 200, 'IP67', 'Cerca de 6 h', catalog.has_bluetooth,
  false, '12" liga leve', 'LED',
  array[
    'Autopropelido (Resolução CONTRAN 996/2023): dispensa CNH, placa, emplacamento e licenciamento',
    'Pode rodar na chuva (IP67)',
    'Alarme, cartão NFC e entrada USB',
    'Marcha à ré',
    'Farol alto e baixo, luz de freio e setas dianteiras e traseiras',
    'Retrovisores e buzina',
    'Protetores laterais completos'
  ],
  array[
    'Carregador bivolt com plugue brasileiro de 3 pinos',
    'Manual em português'
  ],
  true, base.max_position + catalog.offset_position
from catalog cross join base
on conflict on constraint products_brand_model_version_unique do update set
  battery_voltage_v = excluded.battery_voltage_v,
  battery_capacity_ah = excluded.battery_capacity_ah,
  battery_type = excluded.battery_type,
  range_km = excluded.range_km,
  max_load_kg = excluded.max_load_kg,
  ip_rating = excluded.ip_rating,
  charge_time = excluded.charge_time,
  has_bluetooth = excluded.has_bluetooth,
  wheel_size = excluded.wheel_size,
  dashboard = excluded.dashboard,
  features = excluded.features,
  included_items = excluded.included_items;

insert into public.product_variants (product_id, color, quantity)
select product.id, colours.color, 0
from (
  values
    ('ZTR', 'Branco pérola metálico'),
    ('ZTR', 'Azul-escuro metálico'),
    ('ZTR', 'Preto fosco'),
    ('ZTR', 'Vinho-escuro metálico'),
    ('ZTR', 'Cinza-escuro metálico'),
    ('ZTX', 'Azul-escuro metálico'),
    ('ZTX', 'Cinza-escuro metálico'),
    ('ZTX', 'Branco pérola metálico'),
    ('ZWS', 'Azul-escuro metálico'),
    ('ZWS', 'Cinza-escuro fosco'),
    ('ZWS', 'Vinho-escuro metálico'),
    ('ZWS', 'Branco pérola metálico'),
    ('ZWS', 'Preto metálico')
) as colours (model, color)
join public.products as product
  on product.brand = 'Zenthor'
 and product.model = colours.model
 and product.version is null
where not exists (
  select 1
  from public.product_variants as existing
  where existing.product_id = product.id
    and pg_catalog.lower(existing.color) = pg_catalog.lower(colours.color)
);

with faq (question, answer) as (
  values
    ('Qual é a garantia?',
     'A garantia é de 6 meses para motor, bateria e módulo, e de 3 meses para montagem e parte elétrica. É preciso apresentar a nota fiscal original, e a garantia não é transferível.'),
    ('Posso fazer um test ride?',
     'Pode sim! O test ride é feito na pista interna da loja, e você não precisa trazer nada.'),
    ('Precisa de CNH ou placa?',
     'Não precisa. Nossos modelos são autopropelidos, conforme a Resolução 996/2023 do CONTRAN, e por isso dispensam CNH, placa, emplacamento e licenciamento.'),
    ('Quanto custa para carregar?',
     'Uma carga completa custa cerca de R$ 2 a R$ 3 de energia e rende de 70 a 80 km, conforme o modelo. Não tem IPVA, e a manutenção é bem mais barata que a de uma moto a gasolina.'),
    ('Vocês aceitam moto usada na troca?',
     'Não trabalhamos com troca. Vendemos apenas modelos novos, da nossa própria marca.')
),
filled as (
  update public.ai_faqs as existing
  set answer = faq.answer, enabled = true
  from faq
  where existing.question = faq.question
    and pg_catalog.btrim(existing.answer) = ''
  returning existing.question
),
base as (
  select coalesce(max(position), 0) as max_position from public.ai_faqs
)
insert into public.ai_faqs (question, answer, enabled, position)
select faq.question, faq.answer, true,
  base.max_position + row_number() over (order by faq.question)
from faq cross join base
where not exists (
  select 1 from public.ai_faqs as existing where existing.question = faq.question
);

commit;
