#!/usr/bin/env bash
#
# setup.sh — issue-9471 is a schema-cleanup TASK (drop unused columns), not a
# bug to reproduce. There is no broken state to seed. This script instead
# reports the STEP-0 precondition for the record: which columns the file_edits
# table currently has.
#
# NOTE: the warm app DB runs ALL migrations on boot (the worktree's src/migrations
# is mounted), so by the time this runs the drop migration has already applied and
# the columns are GONE from the app DB. The authoritative RED→GREEN precondition
# check lives in the acceptance test's `beforeMigration` hook
# (helperDb.testMigration), which runs against a fresh DB stopped *before* the
# drop migration. This script just reports the current app-DB state.
#
set -euo pipefail
echo "setup: issue-9471 is a column-DROP task — no broken state to seed."

# The app DB name is prairielearn_<workspace> with dashes → underscores
# (the entrypoint normalizes them); CONDUCTOR_WORKSPACE_NAME is e.g. "issue-9471".
DB="prairielearn_$(echo "${CONDUCTOR_WORKSPACE_NAME:-issue-9471}" | tr '-' '_')"
echo "setup: reporting file_edits columns in app DB ($DB):"

psql -h localhost -U postgres -d "$DB" -tAc \
  "SELECT column_name FROM information_schema.columns
   WHERE table_name='file_edits' ORDER BY column_name" 2>&1 \
  | sed 's/^/  - /' || true

n=$(psql -h localhost -U postgres -d "$DB" -tAc \
  "SELECT count(*) FROM information_schema.columns
   WHERE table_name='file_edits' AND column_name IN ('did_save','did_sync')" 2>/dev/null || echo "?")
echo "setup: did_save/did_sync columns present in app DB: $n (expected 0 — drop migration ran on boot)"

echo "setup: done"
