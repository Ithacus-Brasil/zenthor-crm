#!/usr/bin/env bash
# Runs on the GitHub Actions runner: ships a release to the VPS and runs
# deploy.sh, or runs rollback.sh there. An SSH connection failure (exit 255)
# is retried once after 90 seconds.
set -euo pipefail

action="${1:-}"
environment="${2:-}"
sha="${3:-}"

case "$action" in
  deploy | rollback) ;;
  *)
    echo "Usage: ci-remote.sh <deploy|rollback> <staging|production> [sha]" >&2
    exit 2
    ;;
esac

if [[ "$environment" != staging && "$environment" != production ]]; then
  echo "Unsupported deploy environment: $environment" >&2
  exit 2
fi

if [[ "$action" == deploy && ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "deploy needs a full lowercase commit sha." >&2
  exit 2
fi

: "${VPS_HOST:?VPS_HOST is required}"
: "${VPS_SSH_KEY:?VPS_SSH_KEY is required}"
: "${VPS_KNOWN_HOSTS:?VPS_KNOWN_HOSTS is required}"

mkdir -p "$HOME/.ssh"
chmod 700 "$HOME/.ssh"
printf '%s\n' "$VPS_KNOWN_HOSTS" > "$HOME/.ssh/known_hosts"
chmod 600 "$HOME/.ssh/known_hosts"
eval "$(ssh-agent -s)" >/dev/null
trap 'ssh-agent -k >/dev/null' EXIT
printf '%s\n' "$VPS_SSH_KEY" | ssh-add - >/dev/null

ssh_args=(
  -o BatchMode=yes
  -o StrictHostKeyChecking=yes
  -o "UserKnownHostsFile=$HOME/.ssh/known_hosts"
  -o ConnectTimeout=20
  -o ServerAliveInterval=15
  -o ServerAliveCountMax=4
)
remote="deploy@$VPS_HOST"

wait_for_ssh() {
  local attempt
  for attempt in 1 2 3 4 5; do
    if ssh "${ssh_args[@]}" "$remote" true; then
      return 0
    fi
    echo "SSH attempt $attempt/5 failed; retrying"
    sleep 15
  done
  echo "::warning::Could not reach the VPS over SSH after 5 attempts."
  return 255
}

run_deploy() {
  local release="/opt/zenthor/releases/$sha"
  wait_for_ssh || return
  # shellcheck disable=SC2029
  tar -cf - deploy supabase/config.toml supabase/migrations \
    | ssh "${ssh_args[@]}" "$remote" \
      "mkdir -p '$release' && tar -xf - -C '$release'" || return
  # deploy.sh applies migrations before it switches containers; a failure
  # there stops the deploy, and current only moves once deploy.sh succeeded.
  # shellcheck disable=SC2029
  printf '%s' "${GITHUB_TOKEN:?GITHUB_TOKEN is required}" \
    | ssh "${ssh_args[@]}" "$remote" \
      "docker login ghcr.io -u '${GITHUB_ACTOR:?}' --password-stdin && '$release/deploy/scripts/deploy.sh' '$environment' '$sha' && ln -sfnT '$release' /opt/zenthor/current"
}

run_rollback() {
  wait_for_ssh || return
  # shellcheck disable=SC2029
  ssh "${ssh_args[@]}" "$remote" \
    "/opt/zenthor/current/deploy/scripts/rollback.sh '$environment'"
}

run_action() {
  if [[ "$action" == deploy ]]; then
    run_deploy
  else
    run_rollback
  fi
}

status=0
run_action || status=$?
if [[ "$status" -eq 255 ]]; then
  echo "::warning::SSH connection failed; retrying $action once in 90 seconds."
  sleep 90
  status=0
  run_action || status=$?
fi

if [[ "$status" -ne 0 ]]; then
  echo "::error::$action on $environment failed (exit $status)."
  exit "$status"
fi
