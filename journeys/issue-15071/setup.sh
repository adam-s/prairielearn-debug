#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container
# before the scenario (mounted at /workspace/journey/setup.sh). Idempotent:
# run-journey.sh starts from a fresh DB every time.
#
set -euo pipefail
echo "setup: seeding test data…"

# PrairieLearn dev usually loads exampleCourse + dev users on first boot.
# Add only the rows the bug needs. Example:
#
# psql -h postgres -U postgres -d postgres <<'SQL'
#   -- INSERT INTO users (uid, name, ...) VALUES (...);
#   -- enrol, create assessment/instance, set the state that triggers the bug
# SQL

echo "setup: done"
