#!/usr/bin/env bash
#
# setup.sh — seed an assessment instance so the instructor "assessment instance"
# page is reachable, exposing the Change-total-points / Change-total-score
# edit popovers (the styling bug in issue #10523).
#
# Runs inside the app container before the scenario (mounted at
# /workspace/journey/setup.sh). Idempotent: run-journey.sh starts from a fresh
# DB (golden template with exampleCourse already synced) every time.
#
# Postgres runs in THIS container over the local socket; connect with
# `psql -U postgres` (no -h) against the app DB (prairielearn_<journey>, NOT the
# default 'postgres' DB and NOT the _golden snapshot).
set -euo pipefail
echo "setup: seeding student + assessment instance…"

DB="$(psql -U postgres -tA -c \
  "SELECT datname FROM pg_database WHERE datname LIKE 'prairielearn_%' AND datname NOT LIKE '%_golden' ORDER BY datname LIMIT 1")"
if [ -z "$DB" ]; then echo "setup: ERROR could not find app DB" >&2; exit 1; fi
echo "setup: app DB = $DB"

PSQL=(psql -U postgres -d "$DB" -v ON_ERROR_STOP=1)

"${PSQL[@]}" <<'SQL'
-- A student enrolled in course instance 1 (exampleCourse / SectionA).
INSERT INTO users (uid, name, uin, institution_id)
VALUES ('student-10523@example.com', 'Test Student 10523', '100010523', 1)
ON CONFLICT (uid) DO NOTHING;

INSERT INTO enrollments (user_id, course_instance_id, status, first_joined_at)
SELECT u.id, 1, 'joined', CURRENT_TIMESTAMP
FROM users u
WHERE u.uid = 'student-10523@example.com'
ON CONFLICT (user_id, course_instance_id) DO NOTHING;

-- One assessment instance for the Homework-template assessment in CI 1.
-- Non-trivial points so the popover trailing text is meaningful (e.g. "/30").
WITH a AS (
  SELECT id, COALESCE(max_points, 30) AS mp
  FROM assessments
  WHERE course_instance_id = 1
    AND tid = 'homework/template'
  LIMIT 1
), s AS (
  SELECT id AS uid FROM users WHERE uid = 'student-10523@example.com'
)
INSERT INTO assessment_instances
  (assessment_id, user_id, number, open, points, max_points, score_perc, auto_close)
SELECT a.id, s.uid, 1, true, a.mp / 2.0, a.mp, 50, false
FROM a, s
WHERE NOT EXISTS (
  SELECT 1 FROM assessment_instances ai
  WHERE ai.assessment_id = a.id AND ai.user_id = s.uid AND ai.number = 1
);

\echo 'Seeded assessment_instance row(s):'
SELECT ai.id, ai.points, ai.max_points, ai.score_perc
FROM assessment_instances ai
JOIN users u ON u.id = ai.user_id
WHERE u.uid = 'student-10523@example.com';
SQL

# Emit the seeded assessment_instance id to the shared artifacts dir so the
# host-side scenario can navigate straight to the instructor instance page.
mkdir -p /workspace/artifacts
psql -U postgres -d "$DB" -t -A -c \
  "SELECT ai.id FROM assessment_instances ai JOIN users u ON u.id = ai.user_id WHERE u.uid = 'student-10523@example.com' ORDER BY ai.id LIMIT 1" \
  > /workspace/artifacts/seed-instance-id.txt
echo "setup: seeded instance id = $(cat /workspace/artifacts/seed-instance-id.txt)"

echo "setup: done"
