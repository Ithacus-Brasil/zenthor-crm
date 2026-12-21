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
app_dir="${ZENTHOR_APP_DIR:-/opt/zenthor}"
state_dir="$app_dir/state"
deploy_dir="$release_dir/deploy"
env_dir="$app_dir/env"
deploy_user="${ZENTHOR_DEPLOY_USER:-deploy}"

if [[ "$(basename -- "$release_dir")" != "$sha" ]]; then
  echo "The current release directory does not match the requested sha." >&2
  exit 2
fi

if [[ "$environment" == production && "${ALLOW_UNSTAGED_PRODUCTION:-0}" != 1 ]]; then
  staging_history="$state_dir/staging.history"
  promoted=0

  if [[ -f "$staging_history" ]]; then
    while IFS=' ' read -r history_sha _; do
      if [[ "$history_sha" =~ ^[0-9a-f]{7,40}$ ]] \
        && { [[ "$history_sha" == "$sha"* ]] || [[ "$sha" == "$history_sha"* ]]; }; then
        promoted=1
        break
      fi
    done < "$staging_history"
  fi

  if [[ "$promoted" != 1 ]]; then
    echo "Refusing production deploy: $sha was never deployed to staging successfully." >&2
    exit 1
  fi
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
  if [[ "$(stat -c '%U' "$env_file")" != "$deploy_user" ]]; then
    echo "Environment files must be owned by $deploy_user: $env_file" >&2
    exit 1
  fi
done

mkdir -p -- "$state_dir"
chmod 700 -- "$state_dir"
attempt_file="$state_dir/$environment.attempt"
(umask 077; printf '%s\n' "$sha" > "$attempt_file")
chmod 600 -- "$attempt_file"

printf 'WEB_STAGING_IMAGE=ghcr.io/ithacus-brasil/zenthor-crm-web:%s-staging\n' "$sha" > "$deploy_dir/.env"
printf 'WEB_PRODUCTION_IMAGE=ghcr.io/ithacus-brasil/zenthor-crm-web:%s-production\n' "$sha" >> "$deploy_dir/.env"
printf 'WORKER_IMAGE=ghcr.io/ithacus-brasil/zenthor-crm-worker:%s\n' "$sha" >> "$deploy_dir/.env"
chmod 600 "$deploy_dir/.env"

if [[ "${SKIP_MIGRATIONS:-0}" == 1 ]]; then
  echo "Skipping migrations (rollback)"
else
  docker run --rm \
    --env-file "$env_dir/$environment.worker.env" \
    --env "DEPLOYMENT_ENVIRONMENT=$environment" \
    --volume "$release_dir/supabase:/supabase:ro" \
    --volume "$release_dir/deploy/certs/supabase-root-2021-ca.crt:/certs/supabase-ca.crt:ro" \
    node:22-slim \
    sh -ec 'npx --yes supabase@2.122.1 db push --db-url "$DATABASE_URL" --workdir / && npx --yes supabase@2.122.1 db query --db-url "$DATABASE_URL" --workdir / "insert into public.deployment_environment (id, name) values (1, '\''$DEPLOYMENT_ENVIRONMENT'\'') on conflict (id) do nothing" && npx --yes supabase@2.122.1 db query --db-url "$DATABASE_URL" --workdir / "do \$\$ declare target_environment text := \$target\$${DEPLOYMENT_ENVIRONMENT}\$target\$; actual_environment text; begin select name into actual_environment from public.deployment_environment where id = 1; if actual_environment is distinct from target_environment then raise exception using message = pg_catalog.format(\$message\$deployment_environment_mismatch: expected=%s, actual=%s\$message\$, target_environment, coalesce(actual_environment, \$missing\$<missing>\$missing\$)); end if; end \$\$"'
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

mkdir -p -- "$state_dir"
chmod 700 "$state_dir"
history_file="$state_dir/$environment.history"
if [[ ! -f "$history_file" ]]; then
  (umask 077; : > "$history_file")
fi
chmod 600 "$history_file"
printf '%s %s\n' "$sha" "$(date -u +'%Y-%m-%dT%H:%M:%SZ')" >> "$history_file"

declare -A keep_shas=()

retain_releases() {
  local current_target=''
  local current_sha
  local history_file
  local keep_sha
  local release
  local release_name

  if [[ -e "$app_dir/current" || -L "$app_dir/current" ]]; then
    current_target="$(readlink -f -- "$app_dir/current" 2>/dev/null || true)"
    current_sha="${current_target##*/}"
    if [[ "$current_sha" =~ ^[0-9a-f]{7,40}$ ]]; then
      keep_shas["$current_sha"]=1
    fi
  fi

  for history_file in "$state_dir/staging.history" "$state_dir/production.history"; do
    [[ -f "$history_file" ]] || continue
    while IFS= read -r keep_sha; do
      keep_shas["$keep_sha"]=1
    done < <(
      awk '
        NF && length($1) >= 7 && length($1) <= 40 && $1 !~ /[^0-9a-f]/ {
          shas[++total] = $1
        }
        END {
          for (i = total; i > 0 && count < 5; i--) {
            if (!seen[shas[i]]++) {
              print shas[i]
              count++
            }
          }
        }
      ' "$history_file"
    )
  done

  while IFS= read -r keep_sha; do
    keep_shas["$keep_sha"]=1
  done < <(
    find "$app_dir/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %f\n' |
      awk 'length($2) >= 7 && length($2) <= 40 && $2 !~ /[^0-9a-f]/ { print }' |
      sort -nr |
      awk 'NR <= 5 { print $2 }'
  )

  for release in "$app_dir"/releases/*; do
    [[ -d "$release" && ! -L "$release" ]] || continue
    release_name="${release##*/}"
    [[ "$release_name" =~ ^[0-9a-f]{7,40}$ ]] || continue
    [[ -n "${keep_shas[$release_name]:-}" ]] || rm -rf -- "$release"
  done
}

# keep_shas spans both environments' histories because the hosts share images.
prune_release_images() {
  local repo
  local tag
  local image_id
  local sha
  local -A in_use_image_ids=()

  while IFS= read -r image_id; do
    if [[ -n "$image_id" ]]; then
      in_use_image_ids["$image_id"]=1
    fi
  done < <(docker ps -aq | xargs -r docker inspect --format '{{.Image}}')

  while IFS=' ' read -r repo tag image_id; do
    case "$repo" in
      ghcr.io/ithacus-brasil/zenthor-crm-web|ghcr.io/ithacus-brasil/zenthor-crm-worker)
        ;;
      *)
        continue
        ;;
    esac
    [[ -n "$tag" && "$tag" != '<none>' && -n "$image_id" ]] || continue

    sha="${tag%%-*}"
    [[ -z "${keep_shas[$sha]:-}" ]] || continue
    [[ -z "${in_use_image_ids[$image_id]:-}" ]] || continue
    docker image rm "$repo:$tag" || true
  done < <(docker image ls --no-trunc --format '{{.Repository}} {{.Tag}} {{.ID}}')
}

retain_releases
prune_release_images
docker image prune -f
docker builder prune -f --filter until=168h || true
