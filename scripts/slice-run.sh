#!/usr/bin/env bash
#
# slice-run.sh — exercise a slice probe in PL's REAL runtime (the slice skill).
#
# Python probes run INSIDE the warm container, where PL's real Python env lives
# (lxml, the prairielearn package, and the injected pldebug_trace spine). That is
# the fastest empirical layer for a PL Python bug — proven reproducing #14926 by
# running the actual `traverse_and_replace` against the issue's case. TS probes
# run on the host via tsx.
#
# Usage:
#   ./scripts/slice-run.sh <journey-id> path/to/probe.py     # → in-container python
#   ./scripts/slice-run.sh <journey-id> path/to/probe.ts     # → host tsx
#
set -euo pipefail

JOURNEY_ID="${1:?usage: slice-run.sh <journey-id> <probe.py|probe.ts>}"
PROBE="${2:?usage: slice-run.sh <journey-id> <probe.py|probe.ts>}"
C="pl-${JOURNEY_ID}"
[[ -f "$PROBE" ]] || { echo "error: no probe at $PROBE" >&2; exit 1; }

case "$PROBE" in
  *.py)
    docker ps --format '{{.Names}}' | grep -qx "$C" || { echo "error: container $C not running" >&2; exit 1; }
    # Run in PL's python env: lxml + prairielearn importable, mounted pldebug_trace
    # on the path, cwd where the zygote normally runs.
    docker exec -i -e PL_TRACE="${PL_TRACE:-1}" "$C" \
      sh -lc 'cd /PrairieLearn/apps/prairielearn/python && PYTHONPATH=. python3 -' < "$PROBE"
    ;;
  *.ts)
    PL_TRACE="${PL_TRACE:-1}" npx tsx "$PROBE"
    ;;
  *)
    echo "error: probe must end in .py or .ts" >&2; exit 1
    ;;
esac
