#!/usr/bin/env bash
set -euo pipefail

environment="${1:-}"
sha="${2:-}"

if [[ "$environment" != staging && "$environment" != production ]]; then
  echo "Usage: deploy.sh <staging|production> <sha>" >&2
  exit 2
fi

if [[ ! "$sha" =~ ^[0-9a-f]{7,40}$ ]]; then
  echo "Deployment sha must be a lowercase git commit sha." >&2
  exit 2
fi

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
release_dir="$(cd -- "$script_dir/../.." && pwd -P)"
app_dir=/opt/zenthor
deploy_dir="$release_dir/deploy"
env_dir="$app_dir/env"

if [[ "$(basename -- "$release_dir")" != "$sha" ]]; then
  echo "The current release directory does not match the requested sha." >&2
  exit 2
fi

for env_file in "$env_dir/$environment.web.env" "$env_dir/$environment.worker.env"; do
  if [[ ! -f "$env_file" ]]; then
    echo "Missing environment file: $env_file" >&2
    exit 1
  fi
  if [[ "$(stat -c '%a' "$env_file")" != 600 ]]; then
    echo "Environment files must have mode 600: $env_file" >&2
    exit 1
  fi
  if [[ "$(stat -c '%U' "$env_file")" != deploy ]]; then
    echo "Environment files must be owned by deploy: $env_file" >&2
    exit 1
  fi
done

printf 'WEB_STAGING_IMAGE=ghcr.io/ithacus-brasil/zenthor-crm-web:%s-staging\n' "$sha" > "$deploy_dir/.env"
printf 'WEB_PRODUCTION_IMAGE=ghcr.io/ithacus-brasil/zenthor-crm-web:%s-production\n' "$sha" >> "$deploy_dir/.env"
printf 'WORKER_IMAGE=ghcr.io/ithacus-brasil/zenthor-crm-worker:%s\n' "$sha" >> "$deploy_dir/.env"
chmod 600 "$deploy_dir/.env"

if [[ "${SKIP_MIGRATIONS:-0}" == 1 ]]; then
  echo "Skipping migrations (rollback)"
else
  docker run --rm \
    --env-file "$env_dir/$environment.worker.env" \
    --volume "$release_dir/supabase:/supabase:ro" \
    --volume "$release_dir/deploy/certs/supabase-root-2021-ca.crt:/certs/supabase-ca.crt:ro" \
    node:22-slim \
    sh -ec 'npx --yes supabase@2.122.1 db push --db-url "$DATABASE_URL" --workdir /'
fi

compose=(docker compose --project-name zenthor --env-file "$deploy_dir/.env" --file "$deploy_dir/compose.yml")
services=(caddy)
if [[ "$environment" == staging ]]; then
  services+=(web-staging worker-staging)
else
  services+=(web-production worker-production)
  compose+=(--profile production)
fi

if [[ "${SKIP_IMAGE_PULL:-0}" != 1 ]]; then
  trap 'docker logout ghcr.io >/dev/null 2>&1 || true' EXIT
  "${compose[@]}" pull "${services[@]}"
  docker logout ghcr.io
  trap - EXIT
fi

"${compose[@]}" up --detach --wait --wait-timeout 180 "${services[@]}"
docker image prune -f
