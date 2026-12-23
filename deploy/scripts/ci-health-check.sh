#!/usr/bin/env bash
# Runs on the GitHub Actions runner: waits until <url> answers {"status":"ok"}.
set -euo pipefail

url="${1:?Usage: ci-health-check.sh <url> [timeout-seconds]}"
timeout="${2:-120}"
deadline=$((SECONDS + timeout))
attempt=0
body=''

while true; do
  attempt=$((attempt + 1))
  if body="$(curl --fail --silent --show-error --max-time 10 "$url" 2>&1)" \
    && [[ "$(jq -r '.status // empty' <<<"$body" 2>/dev/null)" == ok ]]; then
    echo "Health check passed: $url (attempt $attempt)"
    exit 0
  fi
  if ((SECONDS >= deadline)); then
    echo "::error::Health check failed for $url after ${timeout}s. Last response: ${body:-<none>}"
    exit 1
  fi
  echo "Health check attempt $attempt failed; retrying"
  sleep 10
done
