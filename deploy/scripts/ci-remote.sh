#!/usr/bin/env bash
# Runs on the GitHub Actions runner: ships a release to the VPS and runs
# deploy.sh, or runs rollback.sh there. Remote work holds a VPS-wide lock so
# deploys and rollbacks never overlap. All SSH calls share one multiplexed
# connection. If the VPS never answered (nothing ran there) the script exits 75
# so the workflow can retry on a fresh runner with another IP. A deploy whose
# session dropped after connecting is retried once after 90 seconds; a rollback
# is not.
#
# rollback <env> <sha>: roll back only if <sha> is the environment's latest
# deploy attempt; exits 3 when <sha> never started (nothing to undo).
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

if [[ "$action" == rollback && -n "$sha" && ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "rollback sha must be a full lowercase commit sha." >&2
  exit 2
fi

release_source="${RELEASE_SOURCE:-.}"
remote_app_dir="${ZENTHOR_APP_DIR:-/opt/zenthor}"
printf -v lock_path_arg '%q' "${remote_app_dir%/}/deploy.lock"
lock="flock -w 1800 $lock_path_arg"

: "${VPS_HOST:?VPS_HOST is required}"
: "${VPS_SSH_KEY:?VPS_SSH_KEY is required}"
: "${VPS_KNOWN_HOSTS:?VPS_KNOWN_HOSTS is required}"

mkdir -p "$HOME/.ssh"
chmod 700 "$HOME/.ssh"
printf '%s\n' "$VPS_KNOWN_HOSTS" > "$HOME/.ssh/known_hosts"
chmod 600 "$HOME/.ssh/known_hosts"
remote="deploy@$VPS_HOST"
retry_delay="${SSH_RETRY_DELAY:-15}"
reconnect_pause="${SSH_RECONNECT_PAUSE:-90}"
control_dir="$(mktemp -d)"
eval "$(ssh-agent -s)" >/dev/null
cleanup() {
  ssh -o "ControlPath=$control_dir/%C" -O exit "$remote" >/dev/null 2>&1 || true
  ssh-agent -k >/dev/null
  rm -rf -- "$control_dir"
}
trap cleanup EXIT
printf '%s\n' "$VPS_SSH_KEY" | ssh-add - >/dev/null

ssh_args=(
  -o BatchMode=yes
  -o StrictHostKeyChecking=yes
  -o "UserKnownHostsFile=$HOME/.ssh/known_hosts"
  -o ConnectTimeout=20
  -o ServerAliveInterval=15
  -o ServerAliveCountMax=4
  -o ControlMaster=auto
  -o "ControlPath=$control_dir/%C"
  -o ControlPersist=600
)
connected=false

wait_for_ssh() {
  local attempt
  for attempt in 1 2 3 4 5; do
    if ssh "${ssh_args[@]}" "$remote" true; then
      connected=true
      return 0
    fi
    echo "SSH attempt $attempt/5 failed; retrying"
    sleep "$retry_delay"
  done
  echo "::warning::Could not reach the VPS over SSH after 5 attempts."
  return 255
}

run_deploy() {
  local release="${remote_app_dir%/}/releases/$sha"
  local release_arg
  local deploy_script_arg
  local current_arg
  printf -v release_arg '%q' "$release"
  printf -v deploy_script_arg '%q' "$release/deploy/scripts/deploy.sh"
  printf -v current_arg '%q' "${remote_app_dir%/}/current"
  wait_for_ssh || return
  # shellcheck disable=SC2029
  tar -C "$release_source" -cf - deploy supabase/config.toml supabase/migrations \
    | ssh "${ssh_args[@]}" "$remote" \
      "$lock sh -c \"mkdir -p $release_arg && tar -xf - -C $release_arg\"" || return
  # deploy.sh applies migrations before it switches containers; a failure
  # there stops the deploy, and current only moves once deploy.sh succeeded.
  local remote_command="docker login ghcr.io -u '${GITHUB_ACTOR:?}' --password-stdin && $deploy_script_arg '$environment' '$sha' && ln -sfnT $release_arg $current_arg"
  # shellcheck disable=SC2029
  printf '%s' "${GITHUB_TOKEN:?GITHUB_TOKEN is required}" \
    | ssh "${ssh_args[@]}" "$remote" "$lock sh -c \"$remote_command\""
}

run_rollback() {
  local guard=''
  local status=0
  local attempt_file_arg
  local rollback_script_arg
  printf -v rollback_script_arg '%q' \
    "${remote_app_dir%/}/current/deploy/scripts/rollback.sh"
  if [[ -n "$sha" ]]; then
    printf -v attempt_file_arg '%q' \
      "${remote_app_dir%/}/state/$environment.attempt"
    guard="attempt=\$(cat $attempt_file_arg 2>/dev/null || true)
if [ \"\$attempt\" != '$sha' ]; then
  echo '$sha never started on $environment; nothing to roll back.'
  exit 3
fi"
  fi
  wait_for_ssh || return
  # The script goes over stdin so the remote login shell does not re-parse it;
  # $guard and the arguments are expanded here on purpose.
  # shellcheck disable=SC2029,SC2087
  ssh "${ssh_args[@]}" "$remote" "$lock sh -s" <<EOS || status=$?
set -e
$guard
exec $rollback_script_arg '$environment'
EOS
  if [[ "$status" -eq 255 ]]; then
    echo "::error::SSH dropped during the rollback; not retrying. Check /opt/zenthor/state/$environment.history on the VPS."
    return 1
  fi
  return "$status"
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
if [[ "$status" -eq 255 && "$connected" == true && "$action" == deploy ]]; then
  echo "::warning::SSH connection dropped; retrying the deploy once in ${reconnect_pause} seconds."
  sleep "$reconnect_pause"
  status=0
  run_action || status=$?
fi

if [[ "$status" -ne 0 && "$connected" == false ]]; then
  echo "::warning::The VPS never answered SSH from this runner; nothing ran on the VPS."
  exit 75
fi

if [[ "$action" == rollback && "$status" -eq 3 ]]; then
  exit 3
fi

if [[ "$status" -ne 0 ]]; then
  echo "::error::$action on $environment failed (exit $status)."
  exit "$status"
fi
