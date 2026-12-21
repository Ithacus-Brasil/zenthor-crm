alter table public.ai_settings
  add column store_offering text not null default 'motos elétricas'
  constraint ai_settings_store_offering_check
  check (pg_catalog.char_length(pg_catalog.btrim(store_offering)) between 1 and 80);
