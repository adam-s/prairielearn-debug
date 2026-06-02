#!/usr/bin/env bash
#
# track-pid.sh — record a background PID so cleanup-on-stop can reap it.
# Call after launching any long-lived process (dev server, browser, tail):
#   ./.claude/hooks/track-pid.sh "$!" "label"
set -euo pipefail
PIDFILE="/tmp/prairielearn-debug/pids.list"
mkdir -p "$(dirname "$PIDFILE")"
pid="${1:?usage: track-pid.sh <pid> [label]}"
label="${2:-unlabeled}"
echo "$pid $label" >> "$PIDFILE"
