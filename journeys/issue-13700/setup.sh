#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container
# before the scenario (mounted at /workspace/journey/setup.sh). Idempotent:
# run-journey.sh starts from a fresh DB every time.
#
# Bug: instructorCopyPublicCourseInstance lets a SOFT-DELETED course instance
# that still has share_source_publicly=true be copied, because
# selectOptionalCourseInstanceById does not filter deleted_at.
#
# Seed a course instance that is BOTH publicly shared AND soft-deleted.
set -euo pipefail
echo "setup: seeding test data…"

psql -h postgres -U postgres -d postgres <<'SQL'
  -- Pick the lowest-id course instance from the dev seed and mark it BOTH
  -- publicly shared AND soft-deleted (the bug's trigger state).
  WITH target AS (
    SELECT ci.id
    FROM course_instances ci
    ORDER BY ci.id
    LIMIT 1
  )
  UPDATE course_instances ci
  SET share_source_publicly = TRUE,
      deleted_at = now()
  FROM target
  WHERE ci.id = target.id;

  SELECT id, short_name, share_source_publicly, deleted_at
  FROM course_instances
  WHERE deleted_at IS NOT NULL AND share_source_publicly = TRUE;
SQL

echo "setup: done"
