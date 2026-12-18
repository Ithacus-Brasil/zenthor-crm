# Demo data

Demo records are fictional, marked with `is_demo`, and cannot be inserted or
updated while the database environment is `production`. Unknown deployment
environments fail closed to production.

## Seed staging

First confirm that the release directory on the VPS is the SHA you intend to
seed and that its worker environment file contains `DATABASE_URL`. Then run the
database function through the same Supabase CLI container pattern used by
`deploy/scripts/deploy.sh`:

```sh
cd /opt/zenthor/current
docker run --rm \
  --env-file /opt/zenthor/env/staging.worker.env \
  --volume /opt/zenthor/current/supabase:/supabase:ro \
  node:22-slim \
  sh -ec 'npx --yes supabase@2.122.1 db query --db-url "$DATABASE_URL" --workdir / "select public.seed_demo_data()"'
```

The database function enforces the staging-only check and refuses to seed when
demo rows already exist. `pnpm demo:seed` calls the same function, so only run
it with `DATABASE_URL` pointed at staging; local and production databases are
rejected by the database guard.

## Remove demo data

An active admin can call `select public.remove_demo_data()` through an
authenticated database session. The function reports counts, deletes demo
rows in foreign-key-safe order, and adds one `demo_data_removed` audit entry
containing counts only. It is available in every deployment environment.

Before launch, verify:

```sql
select public.demo_data_counts();
```

The `total` in the returned JSON must be `0`.

## Copying data

Never copy staging demo data to production. Only catalog and settings data may
be copied to production.
