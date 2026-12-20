alter table public.products
  add column max_load_kg integer
    constraint products_max_load_kg_positive
    check (max_load_kg is null or max_load_kg > 0),
  add column ip_rating text
    constraint products_ip_rating_valid
    check (
      ip_rating is null
      or (
        pg_catalog.btrim(ip_rating) <> ''
        and pg_catalog.char_length(ip_rating) <= 20
      )
    ),
  add column has_bluetooth boolean,
  add column accepts_financing boolean not null default false,
  add column features text[] not null default '{}';

comment on column public.products.max_load_kg is
  'Maximum load in kilograms.';
comment on column public.products.ip_rating is
  'Ingress protection rating, for example IP67.';
comment on column public.products.has_bluetooth is
  'Whether Bluetooth is supported; null means unknown.';
comment on column public.products.accepts_financing is
  'Whether financing is available; defaults to false.';
comment on column public.products.features is
  'Shared product equipment and features.';
