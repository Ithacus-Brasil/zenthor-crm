begin;

select plan(1);

select ok(
  not exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
  )
  or exists (
    select 1
    from pg_catalog.pg_publication
    where pubname = 'supabase_realtime'
      and (
        puballtables
        or exists (
          select 1
          from pg_catalog.pg_publication_tables
          where pubname = 'supabase_realtime'
            and schemaname = 'public'
            and tablename = 'contacts'
        )
      )
  ),
  'contacts are included in Supabase Realtime when the publication exists'
);

select * from finish();

rollback;
