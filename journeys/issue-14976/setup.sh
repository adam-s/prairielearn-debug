#!/usr/bin/env bash
set -euo pipefail
# Make exampleCourse a real (non-example) course with the Getting Started checklist
# enabled. It already has questions, a course instance, and assessments, so every
# REQUIRED task is complete (the "add staff" task is optional). This is the exact
# finished-course state where the checklist should auto-dismiss. (Gated-repro path:
# flip the DB flags the app fences off — total license; reverted on teardown.)
psql -U postgres -d prairielearn_issue_14976 -v ON_ERROR_STOP=1 <<'SQL'
UPDATE courses SET example_course = false, show_getting_started = true WHERE id = 1;
SQL
echo "setup: exampleCourse -> non-example, show_getting_started=true (checklist complete)"
