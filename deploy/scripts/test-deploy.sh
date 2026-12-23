#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
source_deploy_script="$script_dir/deploy.sh"
rollback_script="$script_dir/rollback.sh"
ci_remote_script="$script_dir/ci-remote.sh"
ci_health_check_script="$script_dir/ci-health-check.sh"
test_root="$(mktemp -d)"
passed=0
health_server_pid=''
health_server_port=''

cleanup() {
  if [[ -n "$health_server_pid" ]]; then
    kill "$health_server_pid" 2>/dev/null || true
    wait "$health_server_pid" 2>/dev/null || true
  fi
  rm -rf -- "$test_root"
}
trap cleanup EXIT

fail() {
  printf 'not ok - %s\n' "$*" >&2
  exit 1
}

pass() {
  printf 'ok - %s\n' "$1"
  passed=$((passed + 1))
}

repeat_sha() {
  local character="$1"
  local repeated
  printf -v repeated '%*s' 40 ''
  printf '%s' "${repeated// /$character}"
}

new_case() {
  local name="$1"
  case_dir="$test_root/$name"
  app_dir="$case_dir/app"
  docker_log="$case_dir/docker.log"
  mkdir -p "$app_dir/env" "$app_dir/releases"
  : > "$docker_log"
  export ZENTHOR_APP_DIR="$app_dir"
  export ZENTHOR_DEPLOY_USER
  ZENTHOR_DEPLOY_USER="$(id -un)"
  export DOCKER_LOG="$docker_log"
  unset ALLOW_UNSTAGED_PRODUCTION DOCKER_FAIL_MARKER_CHECK DOCKER_FAIL_UP \
    DOCKER_CONTAINER_IDS DOCKER_CONTAINER_IMAGE_IDS DOCKER_IMAGE_LIST \
    ROLLBACK_CALL_LOG SKIP_IMAGE_PULL SKIP_MIGRATIONS || true

  for environment in staging production; do
    for service in web worker; do
      printf 'TEST=value\n' > "$app_dir/env/$environment.$service.env"
      chmod 600 "$app_dir/env/$environment.$service.env"
    done
  done
}

create_release() {
  local sha="$1"
  local release_dir="$app_dir/releases/$sha"
  mkdir -p "$release_dir/deploy/scripts"
  cp "$source_deploy_script" "$release_dir/deploy/scripts/deploy.sh"
  chmod 700 "$release_dir/deploy/scripts/deploy.sh"
}

set_release_mtime() {
  local sha="$1"
  local timestamp="$2"
  touch -m -d "@$timestamp" "$app_dir/releases/$sha"
}

append_history() {
  local history_file="$1"
  local sha="$2"
  if [[ ! -f "$history_file" ]]; then
    (umask 077; : > "$history_file")
  fi
  chmod 600 "$history_file"
  printf '%s 2026-12-14T00:00:00Z\n' "$sha" >> "$history_file"
}

write_attempt() {
  local environment="$1"
  local sha="$2"
  local attempt_file="$app_dir/state/$environment.attempt"
  mkdir -p "$app_dir/state"
  printf '%s\n' "$sha" > "$attempt_file"
  chmod 600 "$attempt_file"
}

run_deploy() {
  local environment="$1"
  local sha="$2"
  SKIP_MIGRATIONS=1 SKIP_IMAGE_PULL=1 \
    "$app_dir/releases/$sha/deploy/scripts/deploy.sh" "$environment" "$sha"
}

test_production_promotion_guard() {
  local sha
  local output
  local status
  sha="$(repeat_sha a)"
  new_case production-guard
  create_release "$sha"

  if output="$(run_deploy production "$sha" 2>&1)"; then
    fail 'production without staging history unexpectedly succeeded'
  else
    status=$?
  fi

  [[ "$status" -eq 1 ]] || fail 'unstaged production deploy did not exit 1'
  [[ "$output" == *"Refusing production deploy: $sha was never deployed to staging successfully."* ]] \
    || fail 'production promotion guard message was not clear'
  [[ ! -s "$docker_log" ]] || fail 'Docker was called before the promotion guard'
  [[ ! -e "$app_dir/state/production.attempt" ]] \
    || fail 'promotion rejection wrote a production attempt marker'
  pass 'production requires a staging-history entry and rejects before Docker'
}

test_staging_then_promote() {
  local sha
  local staging_history
  local production_history
  sha="$(repeat_sha b)"
  new_case staging-promotion
  create_release "$sha"

  run_deploy staging "$sha"
  staging_history="$app_dir/state/staging.history"
  [[ "$(cat "$app_dir/state/staging.attempt")" == "$sha" ]] \
    || fail 'staging deploy did not record its attempt SHA'
  [[ "$(stat -c '%a' "$app_dir/state/staging.attempt")" == 600 ]] \
    || fail 'staging attempt file mode is not 600'
  [[ -f "$staging_history" ]] || fail 'staging history was not created'
  grep -Eq "^$sha [0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$" \
    "$staging_history" || fail 'staging history entry was not UTC ISO-8601'
  [[ "$(stat -c '%a' "$app_dir/state")" == 700 ]] \
    || fail 'state directory mode is not 700'
  [[ "$(stat -c '%a' "$staging_history")" == 600 ]] \
    || fail 'staging history mode is not 600'

  run_deploy production "$sha"
  production_history="$app_dir/state/production.history"
  [[ "$(cat "$app_dir/state/production.attempt")" == "$sha" ]] \
    || fail 'production deploy did not record its attempt SHA'
  [[ "$(stat -c '%a' "$app_dir/state/production.attempt")" == 600 ]] \
    || fail 'production attempt file mode is not 600'
  grep -q "^$sha " "$production_history" \
    || fail 'production of the staged SHA did not succeed'
  pass 'staging history is secured and the same SHA can be promoted'
}

test_break_glass() {
  local sha
  sha="$(repeat_sha c)"
  new_case break-glass
  create_release "$sha"

  ALLOW_UNSTAGED_PRODUCTION=1 run_deploy production "$sha"
  grep -q "^$sha " "$app_dir/state/production.history" \
    || fail 'break-glass production deploy did not succeed'
  pass 'ALLOW_UNSTAGED_PRODUCTION permits the documented break-glass deploy'
}

test_failed_up_does_not_record_history() {
  local sha
  local output
  local status
  sha="$(repeat_sha d)"
  new_case failed-up
  create_release "$sha"

  if output="$(DOCKER_FAIL_UP=1 run_deploy staging "$sha" 2>&1)"; then
    fail 'staging deploy unexpectedly succeeded with a failing compose up'
  else
    status=$?
  fi

  [[ "$status" -ne 0 ]] || fail 'failing compose up returned success'
  [[ ! -e "$app_dir/state/staging.history" ]] \
    || fail 'failed compose up wrote staging history'
  [[ "$(cat "$app_dir/state/staging.attempt")" == "$sha" ]] \
    || fail 'failed compose up did not leave its attempt marker'
  [[ "$(stat -c '%a' "$app_dir/state/staging.attempt")" == 600 ]] \
    || fail 'failed attempt file mode is not 600'
  pass 'failed compose up does not append deployment history'
}

test_marker_mismatch_aborts_before_compose_up() {
  local sha
  local output
  local status
  sha="$(repeat_sha e)"
  new_case marker-mismatch
  create_release "$sha"

  if output="$(DOCKER_FAIL_MARKER_CHECK=1 SKIP_IMAGE_PULL=1 \
    "$app_dir/releases/$sha/deploy/scripts/deploy.sh" staging "$sha" 2>&1)"
  then
    fail 'deployment unexpectedly continued after a marker mismatch'
  else
    status=$?
  fi

  [[ "$status" -ne 0 ]] || fail 'marker mismatch did not return an error'
  [[ "$output" == *"deployment_environment_mismatch: expected=staging, actual=production"* ]] \
    || fail 'marker mismatch error did not include expected and actual values'
  grep -q 'select name into actual_environment from public.deployment_environment where id = 1' \
    "$docker_log" || fail 'deployment did not read back the environment marker'
  grep -q 'deployment_environment_mismatch: expected=%s, actual=%s' "$docker_log" \
    || fail 'deployment did not compare the actual marker with the target'
  ! grep -q 'compose.* up ' "$docker_log" \
    || fail 'compose up ran after a marker mismatch'
  [[ ! -e "$app_dir/state/staging.history" ]] \
    || fail 'marker mismatch wrote staging history'
  pass 'marker mismatch aborts deployment before compose up'
}

test_release_retention() {
  local sha
  local staging_history
  local production_history
  local current_sha
  local sha_one
  local sha_two
  local sha_three
  local sha_four
  local sha_five
  local sha_six
  local sha_seven
  local sha_eight
  local sha_nine
  local sha_a
  local sha_b
  local sha_c
  local sha_d
  local sha_e
  local keep_sha
  local remove_sha
  local base_time
  sha_one="$(repeat_sha 1)"
  sha_two="$(repeat_sha 2)"
  sha_three="$(repeat_sha 3)"
  sha_four="$(repeat_sha 4)"
  sha_five="$(repeat_sha 5)"
  sha_six="$(repeat_sha 6)"
  sha_seven="$(repeat_sha 7)"
  sha_eight="$(repeat_sha 8)"
  sha_nine="$(repeat_sha 9)"
  sha_a="$(repeat_sha a)"
  sha_b="$(repeat_sha b)"
  sha_c="$(repeat_sha c)"
  sha_d="$(repeat_sha d)"
  sha_e="$(repeat_sha e)"
  new_case release-retention
  staging_history="$app_dir/state/staging.history"
  production_history="$app_dir/state/production.history"
  mkdir -p "$app_dir/state"

  for sha in "$sha_one" "$sha_two" "$sha_three" "$sha_four" "$sha_five" \
    "$sha_six" "$sha_seven" "$sha_seven"; do
    create_release "$sha"
    append_history "$staging_history" "$sha"
  done
  for sha in "$sha_eight" "$sha_nine" "$sha_a" "$sha_b" "$sha_c" "$sha_d" \
    "$sha_d"; do
    create_release "$sha"
    append_history "$production_history" "$sha"
  done
  create_release "$sha_e"
  mkdir -p "$app_dir/releases/not-a-sha"
  current_sha="$sha_three"
  ln -s "$app_dir/releases/$current_sha" "$app_dir/current"
  base_time="$(date +%s)"
  set_release_mtime "$sha_one" "$((base_time + 1))"
  set_release_mtime "$sha_two" "$((base_time + 2))"
  set_release_mtime "$sha_three" "$((base_time + 3))"
  set_release_mtime "$sha_four" "$((base_time + 4))"
  set_release_mtime "$sha_five" "$((base_time + 5))"
  set_release_mtime "$sha_six" "$((base_time + 6))"
  set_release_mtime "$sha_seven" "$((base_time + 7))"
  set_release_mtime "$sha_eight" "$((base_time + 8))"
  set_release_mtime "$sha_nine" "$((base_time + 9))"
  set_release_mtime "$sha_a" "$((base_time + 10))"
  set_release_mtime "$sha_b" "$((base_time + 11))"
  set_release_mtime "$sha_c" "$((base_time + 12))"
  set_release_mtime "$sha_d" "$((base_time + 13))"
  set_release_mtime "$sha_e" "$((base_time + 14))"

  run_deploy staging "$sha_e"

  for keep_sha in "$sha_three" "$sha_four" "$sha_five" "$sha_six" "$sha_seven" \
    "$sha_e" "$sha_nine" "$sha_a" "$sha_b" "$sha_c" "$sha_d"; do
    [[ -d "$app_dir/releases/$keep_sha" ]] \
      || fail "retention removed required release $keep_sha"
  done
  for remove_sha in "$sha_one" "$sha_two" "$sha_eight"; do
    [[ ! -e "$app_dir/releases/$remove_sha" ]] \
      || fail "retention kept old release $remove_sha"
  done
  [[ -d "$app_dir/releases/not-a-sha" ]] \
    || fail 'retention removed a directory with a non-SHA name'
  [[ "$(readlink -f -- "$app_dir/current")" == "$app_dir/releases/$current_sha" ]] \
    || fail 'retention changed the current release target'
  pass 'retention keeps current, recent history, and the five newest releases'
}

test_release_image_retention() {
  local retained_sha
  local unused_sha
  local in_use_sha
  local production_sha
  local recent_sha
  local base_time
  local index
  local removed_images
  local in_use_image_id
  local -a recent_shas=()
  local web_repo='ghcr.io/ithacus-brasil/zenthor-crm-web'
  local worker_repo='ghcr.io/ithacus-brasil/zenthor-crm-worker'
  retained_sha="$(repeat_sha 1)"
  production_sha="$(repeat_sha a)"
  unused_sha="$(repeat_sha b)"
  in_use_sha="$(repeat_sha c)"
  new_case release-image-retention
  create_release "$retained_sha"
  mkdir -p "$app_dir/releases/$production_sha" "$app_dir/state"
  for digit in 4 5 6 7 8; do
    recent_sha="$(repeat_sha "$digit")"
    recent_shas+=("$recent_sha")
    mkdir -p "$app_dir/releases/$recent_sha"
  done
  append_history "$app_dir/state/production.history" "$production_sha"
  ln -s "$app_dir/releases/$retained_sha" "$app_dir/current"
  base_time="$(date +%s)"
  set_release_mtime "$production_sha" "$base_time"
  for index in "${!recent_shas[@]}"; do
    set_release_mtime "${recent_shas[$index]}" "$((base_time + index + 1))"
  done
  set_release_mtime "$retained_sha" "$((base_time + 6))"
  export DOCKER_CONTAINER_IDS='container-1'
  in_use_image_id="sha256:$(printf '%064d' 3)"
  export DOCKER_CONTAINER_IMAGE_IDS="$in_use_image_id"
  DOCKER_IMAGE_LIST="$(
    printf '%s %s sha256:%064d\n' \
      "$web_repo" "${retained_sha}-staging" 1 \
      "$web_repo" "${unused_sha}-staging" 2 \
      "$web_repo" "${in_use_sha}-production" 3 \
      "$worker_repo" "$unused_sha" 4 \
      "$web_repo" "${production_sha}-production" 5 \
      "$web_repo" "${production_sha}-staging" 6 \
      "$worker_repo" "$production_sha" 7 \
      caddy latest 8 \
      "$worker_repo" '<none>' 9
  )"
  export DOCKER_IMAGE_LIST

  run_deploy staging "$retained_sha"

  [[ -d "$app_dir/releases/$production_sha" ]] \
    || fail 'staging retention removed a release retained by production history'
  ! grep -q "^$production_sha " "$app_dir/state/staging.history" \
    || fail 'production-history SHA unexpectedly appeared in staging history'
  removed_images="$(sed -n 's/^image rm //p' "$docker_log")"
  [[ "$removed_images" == \
    "$web_repo:${unused_sha}-staging"$'\n'"$worker_repo:$unused_sha" ]] \
    || fail 'image pruning did not remove only unused, non-retained Zenthor tags'
  grep -q '^image ls --no-trunc --format' "$docker_log" \
    || fail 'image listing did not request full image IDs'
  grep -q '^builder prune -f --filter until=168h$' "$docker_log" \
    || fail 'deploy did not prune old builder cache'
  pass 'image pruning preserves cross-environment history, live images, and foreign repositories'
}

test_first_upgrade_retains_newest_releases_without_history() {
  local -a old_shas=()
  local candidate_sha
  local base_time
  local index
  local sha
  candidate_sha="$(repeat_sha e)"
  new_case retention-first-upgrade
  create_release "$candidate_sha"
  for digit in 1 2 3 4 5 6 7; do
    sha="$(repeat_sha "$digit")"
    old_shas+=("$sha")
    mkdir -p "$app_dir/releases/$sha"
  done
  base_time="$(date +%s)"
  set_release_mtime "$candidate_sha" "$((base_time - 10))"
  for index in "${!old_shas[@]}"; do
    set_release_mtime "${old_shas[$index]}" "$((base_time + index + 1))"
  done
  ln -s "$app_dir/releases/$candidate_sha" "$app_dir/current"

  run_deploy staging "$candidate_sha"

  for index in 2 3 4 5 6; do
    [[ -d "$app_dir/releases/${old_shas[$index]}" ]] \
      || fail "first-upgrade retention removed one of the five newest releases: ${old_shas[$index]}"
  done
  for index in 0 1; do
    [[ ! -e "$app_dir/releases/${old_shas[$index]}" ]] \
      || fail "first-upgrade retention kept an older release: ${old_shas[$index]}"
  done
  [[ -d "$app_dir/releases/$candidate_sha" ]] \
    || fail 'first-upgrade retention removed the current candidate'
  pass 'first upgrade keeps the five newest old releases without prior history'
}

test_retention_keeps_untracked_upload() {
  local deploy_sha
  local upload_sha
  local base_time
  deploy_sha="$(repeat_sha d)"
  upload_sha="$(repeat_sha f)"
  new_case retention-untracked-upload
  create_release "$deploy_sha"
  mkdir -p "$app_dir/releases/$upload_sha"
  mkdir -p "$app_dir/state"
  append_history "$app_dir/state/staging.history" "$deploy_sha"
  ln -s "$app_dir/releases/$deploy_sha" "$app_dir/current"
  base_time="$(date +%s)"
  set_release_mtime "$deploy_sha" "$((base_time - 1))"
  set_release_mtime "$upload_sha" "$((base_time + 1))"

  run_deploy production "$deploy_sha"

  ! grep -q "^$upload_sha " "$app_dir/state/staging.history" \
    || fail 'concurrent upload unexpectedly appeared in staging history'
  ! grep -q "^$upload_sha " "$app_dir/state/production.history" \
    || fail 'concurrent upload unexpectedly appeared in production history'
  [[ -d "$app_dir/releases/$upload_sha" ]] \
    || fail 'production retention removed a newer release being uploaded by staging'
  pass 'production retention preserves a newer upload absent from both histories'
}

write_fake_remote_rollback_script() {
  local sha="$1"
  local rollback_path="$app_dir/releases/$sha/deploy/scripts/rollback.sh"
  mkdir -p "$(dirname -- "$rollback_path")"
  cat > "$rollback_path" <<'ROLLBACK'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$1" > "$ROLLBACK_CALL_LOG"
ROLLBACK
  chmod 700 "$rollback_path"
}

write_rollback_deploy_script() {
  local sha="$1"
  cat > "$app_dir/releases/$sha/deploy/scripts/deploy.sh" <<'DEPLOY'
#!/usr/bin/env bash
printf '%s|%s|%s|%s\n' \
  "$1" "$2" "${SKIP_MIGRATIONS:-}" "${SKIP_IMAGE_PULL:-}" > "$ROLLBACK_CALL_LOG"
DEPLOY
  chmod 700 "$app_dir/releases/$sha/deploy/scripts/deploy.sh"
}

test_rollback_previous_distinct_sha() {
  local current_sha
  local previous_sha
  local output
  previous_sha="$(repeat_sha f)"
  current_sha="$(repeat_sha 9)"
  new_case rollback-previous
  mkdir -p "$app_dir/state"
  append_history "$app_dir/state/staging.history" "$previous_sha"
  append_history "$app_dir/state/staging.history" "$current_sha"
  append_history "$app_dir/state/staging.history" "$current_sha"
  create_release "$previous_sha"
  create_release "$current_sha"
  write_rollback_deploy_script "$previous_sha"
  ln -s "$app_dir/releases/$current_sha" "$app_dir/current"
  export ROLLBACK_CALL_LOG="$case_dir/rollback-call.log"

  output="$("$rollback_script" staging 2>&1)" || fail "rollback failed: $output"
  [[ "$(readlink -f -- "$app_dir/current")" == "$app_dir/releases/$previous_sha" ]] \
    || fail 'rollback did not repoint current to the previous distinct SHA'
  [[ "$(cat "$ROLLBACK_CALL_LOG")" == "staging|$previous_sha|1|1" ]] \
    || fail 'rollback did not pass its environment, SHA, and skip flags'
  pass 'rollback selects the previous distinct SHA and skips migrations'
}

test_rollback_failed_candidate_uses_last_success() {
  local previous_sha
  local last_sha
  local candidate_sha
  local output
  previous_sha="$(repeat_sha f)"
  last_sha="$(repeat_sha 9)"
  candidate_sha="$(repeat_sha 8)"
  new_case rollback-failed-candidate
  mkdir -p "$app_dir/state"
  append_history "$app_dir/state/staging.history" "$previous_sha"
  append_history "$app_dir/state/staging.history" "$last_sha"
  write_attempt staging "$candidate_sha"
  create_release "$previous_sha"
  create_release "$last_sha"
  create_release "$candidate_sha"
  write_rollback_deploy_script "$last_sha"
  ln -s "$app_dir/releases/$candidate_sha" "$app_dir/current"
  export ROLLBACK_CALL_LOG="$case_dir/rollback-call.log"

  output="$("$rollback_script" staging 2>&1)" || fail "rollback failed: $output"
  [[ "$(readlink -f -- "$app_dir/current")" == "$app_dir/releases/$last_sha" ]] \
    || fail 'rollback did not select the last successful release'
  [[ "$(cat "$ROLLBACK_CALL_LOG")" == "staging|$last_sha|1|1" ]] \
    || fail 'rollback did not deploy the last successful SHA with skip flags'
  pass 'rollback selects the last successful release after a failed candidate'
}

test_rollback_failed_candidate_with_one_success() {
  local last_sha
  local candidate_sha
  local output
  last_sha="$(repeat_sha 7)"
  candidate_sha="$(repeat_sha 6)"
  new_case rollback-single-success-failed-candidate
  mkdir -p "$app_dir/state"
  append_history "$app_dir/state/staging.history" "$last_sha"
  write_attempt staging "$candidate_sha"
  create_release "$last_sha"
  create_release "$candidate_sha"
  write_rollback_deploy_script "$last_sha"
  ln -s "$app_dir/releases/$candidate_sha" "$app_dir/current"
  export ROLLBACK_CALL_LOG="$case_dir/rollback-call.log"

  output="$("$rollback_script" staging 2>&1)" || fail "rollback failed: $output"
  [[ "$(readlink -f -- "$app_dir/current")" == "$app_dir/releases/$last_sha" ]] \
    || fail 'rollback did not select the only successful release'
  [[ "$(cat "$ROLLBACK_CALL_LOG")" == "staging|$last_sha|1|1" ]] \
    || fail 'rollback did not deploy the only successful SHA with skip flags'
  pass 'rollback selects the only successful release after a failed candidate'
}

test_rollback_shared_current_uses_environment_attempt() {
  local production_previous_sha
  local production_last_sha
  local staging_sha
  local output
  production_previous_sha="$(repeat_sha a)"
  production_last_sha="$(repeat_sha b)"
  staging_sha="$(repeat_sha c)"
  new_case rollback-shared-current
  mkdir -p "$app_dir/state"
  append_history "$app_dir/state/production.history" "$production_previous_sha"
  append_history "$app_dir/state/production.history" "$production_last_sha"
  append_history "$app_dir/state/staging.history" "$staging_sha"
  write_attempt staging "$staging_sha"
  create_release "$production_previous_sha"
  create_release "$production_last_sha"
  create_release "$staging_sha"
  write_rollback_deploy_script "$production_previous_sha"
  ln -s "$app_dir/releases/$staging_sha" "$app_dir/current"
  export ROLLBACK_CALL_LOG="$case_dir/rollback-call.log"

  output="$("$rollback_script" production 2>&1)" || fail "rollback failed: $output"
  [[ "$(readlink -f -- "$app_dir/current")" == "$app_dir/releases/$production_previous_sha" ]] \
    || fail 'production rollback did not use production history despite shared current'
  [[ "$(cat "$ROLLBACK_CALL_LOG")" == "production|$production_previous_sha|1|1" ]] \
    || fail 'production rollback did not deploy its previous distinct SHA'
  pass 'shared current does not make production rollback mistake staging for a failed candidate'
}

test_rollback_without_previous_sha() {
  local sha
  local output
  local status
  sha="$(repeat_sha 8)"
  new_case rollback-no-previous
  mkdir -p "$app_dir/state"
  append_history "$app_dir/state/staging.history" "$sha"
  create_release "$sha"
  ln -s "$app_dir/releases/$sha" "$app_dir/current"

  if output="$("$rollback_script" staging 2>&1)"; then
    fail 'rollback unexpectedly succeeded without a previous SHA'
  else
    status=$?
  fi

  [[ "$status" -eq 1 ]] || fail 'rollback without a previous SHA did not exit 1'
  [[ "$output" == *'No previous distinct deployment found for staging.'* ]] \
    || fail 'rollback without a previous SHA did not report a clear error'
  [[ "$(readlink -f -- "$app_dir/current")" == "$app_dir/releases/$sha" ]] \
    || fail 'rollback changed current when no previous SHA exists'
  pass 'rollback reports a clear error when history has no previous SHA'
}

test_rollback_missing_release() {
  local current_sha
  local previous_sha
  local output
  local status
  previous_sha="$(repeat_sha a)"
  current_sha="$(repeat_sha b)"
  new_case rollback-missing-release
  mkdir -p "$app_dir/state"
  append_history "$app_dir/state/staging.history" "$previous_sha"
  append_history "$app_dir/state/staging.history" "$current_sha"
  create_release "$current_sha"
  ln -s "$app_dir/releases/$current_sha" "$app_dir/current"

  if output="$("$rollback_script" staging 2>&1)"; then
    fail 'rollback unexpectedly succeeded when the previous release was missing'
  else
    status=$?
  fi

  [[ "$status" -eq 1 ]] || fail 'rollback with a missing release did not exit 1'
  [[ "$output" == *"Previous release not found: $app_dir/releases/$previous_sha"* ]] \
    || fail 'rollback with a missing release did not report a clear error'
  [[ "$(readlink -f -- "$app_dir/current")" == "$app_dir/releases/$current_sha" ]] \
    || fail 'rollback changed current when the previous release is missing'
  pass 'rollback reports a clear error when a previous release is gone'
}

start_health_server() {
  local root="$test_root/health-server"
  local log_file="$test_root/health-server.log"
  mkdir -p "$root/api"
  printf '{"status":"ok"}\n' > "$root/api/health"
  health_server_port="$(python3 -c \
    'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"
  python3 -m http.server "$health_server_port" \
    --bind 127.0.0.1 --directory "$root" > "$log_file" 2>&1 &
  health_server_pid=$!

  for _ in {1..50}; do
    if curl --fail --silent \
      "http://127.0.0.1:$health_server_port/api/health" >/dev/null
    then
      return
    fi
    sleep 0.1
  done
  fail 'local health-check server did not start'
}

stop_health_server() {
  kill "$health_server_pid" 2>/dev/null || true
  wait "$health_server_pid" 2>/dev/null || true
  health_server_pid=''
}

assert_health_check_fails() {
  local label="$1"
  local url="$2"
  local output
  local status

  if output="$(timeout 3 "$ci_health_check_script" "$url" 0 2>&1)"; then
    fail "$label unexpectedly passed"
  else
    status=$?
  fi

  [[ "$status" -eq 1 ]] || fail "$label did not exit 1 within three seconds"
  [[ "$output" == *'::error::Health check failed'* ]] \
    || fail "$label did not print an Actions error"
  pass "$label fails within three seconds and prints an Actions error"
}

test_ci_health_check() {
  local url="http://127.0.0.1"

  start_health_server
  url="$url:$health_server_port/api/health"
  "$ci_health_check_script" "$url" 2 >/dev/null \
    || fail 'health check did not accept a local ok response'
  pass 'health check accepts a local JSON ok response'

  printf '{"status":"down"}\n' > "$test_root/health-server/api/health"
  assert_health_check_fails 'health check rejects a down response' "$url"

  stop_health_server
  assert_health_check_fails 'health check rejects a closed port' "$url"
}

assert_ci_remote_exit_two() {
  local label="$1"
  shift
  local output
  local status

  if output="$(env -u VPS_HOST -u VPS_SSH_KEY -u VPS_KNOWN_HOSTS \
    "$ci_remote_script" "$@" 2>&1)"; then
    fail "$label unexpectedly passed"
  else
    status=$?
  fi

  [[ "$status" -eq 2 ]] || fail "$label did not exit 2: $output"
  pass "$label exits 2 before requiring SSH configuration"
}

test_ci_remote_argument_validation() {
  assert_ci_remote_exit_two 'unknown remote action' invalid staging
  assert_ci_remote_exit_two 'unknown remote environment' deploy unknown \
    "$(repeat_sha a)"
  assert_ci_remote_exit_two 'short deploy SHA' deploy staging abc
  assert_ci_remote_exit_two 'short rollback SHA' rollback staging abc
}

test_ci_remote_rollback_skips_candidate_that_never_started() {
  local current_sha
  local candidate_sha
  local output
  local status
  local remote_stdin
  current_sha="$(repeat_sha a)"
  candidate_sha="$(repeat_sha b)"
  new_case ci-remote-rollback-never-started
  mkdir -p "$app_dir/state"
  write_attempt production "$current_sha"
  create_release "$current_sha"
  ln -s "$app_dir/releases/$current_sha" "$app_dir/current"
  write_fake_remote_rollback_script "$current_sha"
  export SSH_ARGS_LOG="$case_dir/ssh-args.log"
  export SSH_STDIN_LOG="$case_dir/ssh-stdin.log"
  export ROLLBACK_CALL_LOG="$case_dir/rollback-call.log"

  if output="$(
    HOME="$case_dir/home" \
      VPS_HOST=example.invalid \
      VPS_SSH_KEY=test-only-not-a-key \
      VPS_KNOWN_HOSTS='example.invalid ssh-ed25519 AAAA' \
      "$ci_remote_script" rollback production "$candidate_sha" 2>&1
  )"; then
    fail 'rollback unexpectedly ran for a candidate that never started'
  else
    status=$?
  fi

  [[ "$status" -eq 3 ]] || fail 'never-started rollback did not exit 3'
  [[ "$output" == *"$candidate_sha never started on production; nothing to roll back."* ]] \
    || fail 'never-started rollback did not explain that production was unchanged'
  [[ ! -e "$ROLLBACK_CALL_LOG" ]] \
    || fail 'rollback.sh ran for a candidate that never started'
  remote_stdin="$(cat "$SSH_STDIN_LOG")"
  [[ "$remote_stdin" == *"if [ \"\$attempt\" != '$candidate_sha' ]; then"* ]] \
    || fail 'remote rollback script omitted the attempt guard'
  [[ "$remote_stdin" == *"rollback.sh 'production'"* ]] \
    || fail 'remote rollback script did not target production'
  grep -Fq 'flock -w 1800' "$SSH_ARGS_LOG" \
    || fail 'remote rollback command did not use the VPS lock'
  pass 'remote rollback skips a candidate that never started on production'
}

test_ci_remote_unreachable_exits_75() {
  local output
  local status
  new_case ci-remote-unreachable
  export SSH_ARGS_LOG="$case_dir/ssh-args.log"
  export SSH_STDIN_LOG="$case_dir/ssh-stdin.log"

  if output="$(
    HOME="$case_dir/home" \
      SSH_FAKE_UNREACHABLE=1 \
      SSH_RETRY_DELAY=0 \
      SSH_RECONNECT_PAUSE=0 \
      VPS_HOST=example.invalid \
      VPS_SSH_KEY=test-only-not-a-key \
      VPS_KNOWN_HOSTS='example.invalid ssh-ed25519 AAAA' \
      "$ci_remote_script" deploy staging "$(repeat_sha e)" 2>&1
  )"; then
    fail 'deploy unexpectedly succeeded with the VPS unreachable'
  else
    status=$?
  fi

  [[ "$status" -eq 75 ]] || fail "unreachable deploy did not exit 75 (exit $status): $output"
  [[ "$(grep -c ' true$' "$SSH_ARGS_LOG")" -eq 5 ]] \
    || fail 'unreachable deploy did not probe exactly five times'
  [[ ! -e "$SSH_STDIN_LOG" ]] || fail 'unreachable deploy sent a remote command'
  grep -Fq 'ControlMaster=auto' "$SSH_ARGS_LOG" \
    || fail 'ssh calls do not share a multiplexed connection'
  pass 'unreachable VPS exits 75 without running anything remotely'
}

test_ci_remote_rollback_runs_for_started_candidate() {
  local current_sha
  local candidate_sha
  local output
  local remote_stdin
  current_sha="$(repeat_sha c)"
  candidate_sha="$(repeat_sha d)"
  new_case ci-remote-rollback-started
  mkdir -p "$app_dir/state"
  write_attempt production "$candidate_sha"
  create_release "$current_sha"
  ln -s "$app_dir/releases/$current_sha" "$app_dir/current"
  write_fake_remote_rollback_script "$current_sha"
  export SSH_ARGS_LOG="$case_dir/ssh-args.log"
  export SSH_STDIN_LOG="$case_dir/ssh-stdin.log"
  export ROLLBACK_CALL_LOG="$case_dir/rollback-call.log"

  output="$(
    HOME="$case_dir/home" \
      VPS_HOST=example.invalid \
      VPS_SSH_KEY=test-only-not-a-key \
      VPS_KNOWN_HOSTS='example.invalid ssh-ed25519 AAAA' \
      "$ci_remote_script" rollback production "$candidate_sha" 2>&1
  )" || fail "rollback failed for a started candidate: $output"

  [[ "$(cat "$ROLLBACK_CALL_LOG")" == production ]] \
    || fail 'rollback.sh did not run with production for a started candidate'
  remote_stdin="$(cat "$SSH_STDIN_LOG")"
  [[ "$remote_stdin" == *"rollback.sh 'production'"* ]] \
    || fail 'remote rollback script did not target production'
  grep -Fq 'flock -w 1800' "$SSH_ARGS_LOG" \
    || fail 'remote rollback command did not use the VPS lock'
  pass 'remote rollback runs for the latest started production candidate'
}

mkdir -p "$test_root/bin"
cat > "$test_root/bin/docker" <<'DOCKER'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$DOCKER_LOG"
if [[ "${DOCKER_FAIL_UP:-0}" == 1 ]]; then
  for argument in "$@"; do
    [[ "$argument" != up ]] || exit 1
  done
fi
if [[ "${DOCKER_FAIL_MARKER_CHECK:-0}" == 1 ]] \
  && [[ "$*" == *deployment_environment_mismatch* ]]; then
  echo 'deployment_environment_mismatch: expected=staging, actual=production' >&2
  exit 1
fi
case "${1:-}" in
  ps)
    printf '%s\n' "${DOCKER_CONTAINER_IDS:-}"
    ;;
  inspect)
    printf '%s\n' "${DOCKER_CONTAINER_IMAGE_IDS:-}"
    ;;
  image)
    if [[ "${2:-}" == ls ]]; then
      if [[ "$*" == *--no-trunc* ]]; then
        printf '%s\n' "${DOCKER_IMAGE_LIST:-}"
      else
        while IFS=' ' read -r repository image_tag image_id; do
          [[ -n "$repository" ]] || continue
          printf '%s %s %s\n' \
            "$repository" "$image_tag" "${image_id:0:19}"
        done <<< "${DOCKER_IMAGE_LIST:-}"
      fi
    fi
    ;;
esac
DOCKER
chmod 700 "$test_root/bin/docker"
cat > "$test_root/bin/ssh" <<'SSH'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" >> "$SSH_ARGS_LOG"
if [[ -n "${SSH_FAKE_UNREACHABLE:-}" ]]; then
  echo 'ssh: connect to host example.invalid port 22: Connection timed out' >&2
  exit 255
fi
if [[ " $* " == *' -O '* || "${@: -1}" == true ]]; then
  exit 0
fi
cat > "$SSH_STDIN_LOG"
sh < "$SSH_STDIN_LOG"
SSH
chmod 700 "$test_root/bin/ssh"
cat > "$test_root/bin/ssh-add" <<'SSH_ADD'
#!/usr/bin/env bash
cat >/dev/null
SSH_ADD
chmod 700 "$test_root/bin/ssh-add"
export PATH="$test_root/bin:$PATH"

test_production_promotion_guard
test_staging_then_promote
test_break_glass
test_failed_up_does_not_record_history
test_marker_mismatch_aborts_before_compose_up
test_release_retention
test_release_image_retention
test_first_upgrade_retains_newest_releases_without_history
test_retention_keeps_untracked_upload
test_rollback_previous_distinct_sha
test_rollback_failed_candidate_uses_last_success
test_rollback_failed_candidate_with_one_success
test_rollback_shared_current_uses_environment_attempt
test_rollback_without_previous_sha
test_rollback_missing_release
test_ci_health_check
test_ci_remote_argument_validation
test_ci_remote_rollback_skips_candidate_that_never_started
test_ci_remote_rollback_runs_for_started_candidate
test_ci_remote_unreachable_exits_75

printf 'All %s deploy tests passed.\n' "$passed"
