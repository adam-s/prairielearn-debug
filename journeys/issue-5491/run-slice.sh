#!/usr/bin/env bash
# Run the issue-5491 slice probe inside the warm pl container.
# The graders/ tree is NOT mounted into the warm `pl` container, so we docker cp
# the worktree's python_autograder into /tmp/ag right before each run -> the probe
# always exercises the CURRENT worktree source (before- or after-fix).
set -euo pipefail
C=pl-issue-5491
WT=/tmp/prairielearn-debug-worktrees/issue-5491/prairielearn/graders/python/python_autograder
PROBE="${1:-/tmp/pld-B/journeys/issue-5491/slice-probe.py}"

docker ps --format '{{.Names}}' | grep -qx "$C" || { echo "error: $C not running" >&2; exit 1; }
docker exec "$C" sh -lc 'rm -rf /tmp/ag'
docker cp "$WT" "$C":/tmp/ag >/dev/null
echo "── re-synced worktree autograder -> $C:/tmp/ag"
docker exec -i -e PL_TRACE="${PL_TRACE:-1}" -e PL_AG_DIR=/tmp/ag "$C" \
  sh -lc 'python3 -' < "$PROBE"
