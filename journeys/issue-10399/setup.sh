#!/usr/bin/env bash
#
# setup.sh — seed the broken state for issue-10399 (rubric popovers orphaned on collapse).
#
# Runs inside the app container after db-reset (golden template already has the
# worktree's exampleCourse synced, incl. the "homework/manualGrading" assessment).
# Idempotent: run-journey.sh resets to the golden template before every run.
#
# The bug is a pure client-side interaction on the STUDENT view of a manually-graded
# question whose rubric item has an explanation. The full repro flow (student submits,
# instructor builds + applies a rubric with an explanation, student re-views) is driven
# in scenario.ts via the real UI/HTTP endpoints — the most faithful reproduction.
#
# setup.sh's only job: the exampleCourse manualGrading assessment's allowAccess windows
# all end in 2023, so a student cannot submit "today". Widen every access rule for that
# assessment to a far-future end_date so the student can open it and submit now. (DB-only,
# survives every reset because this runs *after* db-reset.)
#
set -euo pipefail
echo "setup: widening manualGrading access window so a student can submit today…"

# The journey DB is prairielearn_<sanitized CONDUCTOR_WORKSPACE_NAME> (see pl-entrypoint.sh /
# db-reset.sh). Derive it the same way so we hit the DB the app actually uses, not `postgres`.
SUF="$(printf '%s' "${CONDUCTOR_WORKSPACE_NAME:-debug}" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | cut -c1-50)"
DB="prairielearn_${SUF}"
echo "setup: target DB = ${DB}"
PSQL=(psql -v ON_ERROR_STOP=1 -U postgres -d "${DB}")

"${PSQL[@]}" <<'SQL'
-- The manually-graded example assessment (exampleCourse → SectionA → homework/manualGrading).
-- Identify it by title to avoid coupling to a specific id.
WITH target AS (
  SELECT a.id
  FROM assessments a
  WHERE a.title = 'Homework with autograded and manually graded questions'
)
UPDATE assessment_access_rules r
SET end_date = TIMESTAMPTZ '2099-12-31 23:59:59+00',
    start_date = COALESCE(r.start_date, TIMESTAMPTZ '2000-01-01 00:00:00+00')
FROM target
WHERE r.assessment_id = target.id;

-- Report what we changed (visible in setup logs).
SELECT a.id AS assessment_id, a.title, count(r.*) AS rules_widened
FROM assessments a
JOIN assessment_access_rules r ON r.assessment_id = a.id
WHERE a.title = 'Homework with autograded and manually graded questions'
GROUP BY a.id, a.title;
SQL

echo "setup: done"
