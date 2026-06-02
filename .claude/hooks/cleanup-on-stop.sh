#!/usr/bin/env bash
#
# Stop hook — reap tracked background processes so nothing lingers between
# journeys (the harness invariant: no stray dev servers, browsers, or tails).
# Best-effort: never fails the stop.
set -uo pipefail
PIDFILE="/tmp/prairielearn-debug/pids.list"
[[ -f "$PIDFILE" ]] || { echo '{}'; exit 0; }

while read -r pid label; do
  [[ -n "${pid:-}" ]] || continue
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null && echo "reaped $pid ($label)" >&2
  fi
done < "$PIDFILE"

rm -f "$PIDFILE"
echo '{}'
