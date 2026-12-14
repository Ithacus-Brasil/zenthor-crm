#!/usr/bin/env bash
set -euo pipefail

environment="${1:-}"

if [[ "$environment" != staging && "$environment" != production ]]; then
  echo "Usage: rollback.sh <staging|production>" >&2
  exit 2
fi

app_dir="${ZENTHOR_APP_DIR:-/opt/zenthor}"
history_file="$app_dir/state/$environment.history"

if [[ ! -f "$history_file" ]]; then
  echo "No deployment history found for $environment." >&2
  exit 1
fi

last_sha=''
previous_sha=''
while IFS=' ' read -r history_sha _; do
  [[ "$history_sha" =~ ^[0-9a-f]{7,40}$ ]] || continue

  if [[ -z "$last_sha" ]]; then
    last_sha="$history_sha"
  elif [[ "$history_sha" != "$last_sha" ]]; then
    previous_sha="$history_sha"
    break
  fi
done < <(tac "$history_file")

if [[ -z "$last_sha" ]]; then
  echo "No deployment SHA found for $environment." >&2
  exit 1
fi

current_target="$(readlink -e -- "$app_dir/current" 2>/dev/null || true)"
last_release="$(readlink -e -- "$app_dir/releases/$last_sha" 2>/dev/null || true)"
if [[ -n "$last_release" && "$current_target" == "$last_release" ]]; then
  if [[ -z "$previous_sha" ]]; then
    echo "No previous distinct deployment found for $environment." >&2
    exit 1
  fi
  rollback_sha="$previous_sha"
else
  rollback_sha="$last_sha"
fi

release_dir="$app_dir/releases/$rollback_sha"
deploy_script="$release_dir/deploy/scripts/deploy.sh"

if [[ ! -f "$deploy_script" ]]; then
  echo "Previous release not found: $release_dir" >&2
  exit 1
fi

ln -sfnT -- "$release_dir" "$app_dir/current"
SKIP_MIGRATIONS=1 \
  SKIP_IMAGE_PULL="${SKIP_IMAGE_PULL:-1}" \
  "$deploy_script" "$environment" "$rollback_sha"
