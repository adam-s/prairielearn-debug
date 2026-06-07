#!/usr/bin/env bash
#
# setup.sh — seed the issue-5092 broken state for the UI scenario.
#
# Scenario: a dedicated student has an individual (non-group) Homework assessment
# instance open, and THEN the assessment is switched to group work
# (`team_work = true` + a team_configs row, exactly what sync produces from
# `groupWork: true`). The pre-existing individual instance is intentionally left
# untouched (team_id stays NULL) — that mismatch is the bug.
#
# The scenario reproduces both broken surfaces:
#   - the student opening THEIR OWN instance (403 Access denied, pre-fix)
#   - an instructor opening that instance     (500 Incorrect rowCount, pre-fix)
#
# Idempotent: run-journey.sh starts from a fresh DB every run.
set -euo pipefail
echo "setup: seeding issue-5092 state…"

# Postgres runs inside this same container (make start-support); the app DB is the
# non-golden prairielearn_* database. Connect via the local socket as postgres.
DB="$(psql -U postgres -tAc "SELECT datname FROM pg_database WHERE datname LIKE 'prairielearn_%' AND datname NOT LIKE '%_golden' ORDER BY datname LIMIT 1")"
DB="${DB:-prairielearn}"
echo "setup: using database $DB"
PSQL="psql -v ON_ERROR_STOP=1 -U postgres -d ${DB} -t -A"

# 1. The example HW assessment in course instance 1.
ASSESSMENT_ID="$($PSQL -c "
  SELECT a.id FROM assessments a
  WHERE a.course_instance_id = 1 AND a.type = 'Homework' AND a.deleted_at IS NULL
  ORDER BY a.id LIMIT 1;")"
echo "setup: assessment_id=$ASSESSMENT_ID"

# 2. Create a dedicated student user (uid student5092@example.com) and enroll them.
STUDENT_UID="student5092@example.com"
$PSQL -c "
  INSERT INTO users (uid, name, uin, institution_id)
  SELECT '${STUDENT_UID}', 'Student 5092', '5559092', 1
  WHERE NOT EXISTS (SELECT 1 FROM users WHERE uid = '${STUDENT_UID}');"
STUDENT_ID="$($PSQL -c "SELECT id FROM users WHERE uid = '${STUDENT_UID}' LIMIT 1;")"
echo "setup: student user_id=$STUDENT_ID ($STUDENT_UID)"
$PSQL -c "
  INSERT INTO enrollments (user_id, course_instance_id, status, first_joined_at)
  SELECT ${STUDENT_ID}, 1, 'joined', now()
  WHERE NOT EXISTS (
    SELECT 1 FROM enrollments WHERE user_id = ${STUDENT_ID} AND course_instance_id = 1
  );"

# 3. Create an individual assessment instance owned by the student, if missing
#    (team_id NULL = individual). Minimal valid row; defaults cover the rest.
$PSQL -c "
  INSERT INTO assessment_instances
    (assessment_id, user_id, auth_user_id, number, open, date, modified_at, max_points)
  SELECT ${ASSESSMENT_ID}, ${STUDENT_ID}, ${STUDENT_ID}, 1, TRUE, now(), now(), 100
  WHERE NOT EXISTS (
    SELECT 1 FROM assessment_instances
    WHERE assessment_id = ${ASSESSMENT_ID} AND user_id = ${STUDENT_ID}
  );"

# 4. Flip the assessment to group work (post-sync state) WITHOUT migrating the
#    existing individual instance. This is the exact mismatch the issue describes.
$PSQL -c "UPDATE assessments SET team_work = TRUE WHERE id = ${ASSESSMENT_ID};"
$PSQL -c "
  INSERT INTO team_configs (assessment_id, course_instance_id, minimum, maximum)
  SELECT ${ASSESSMENT_ID}, a.course_instance_id, 1, 5
  FROM assessments a WHERE a.id = ${ASSESSMENT_ID}
  ON CONFLICT (assessment_id) DO UPDATE SET deleted_at = NULL;"

AI_ID="$($PSQL -c "
  SELECT id FROM assessment_instances
  WHERE assessment_id = ${ASSESSMENT_ID} AND user_id = ${STUDENT_ID}
  ORDER BY id LIMIT 1;")"
echo "setup: individual assessment_instance_id=$AI_ID (team_id NULL, assessment now team_work=true)"

# ARTIFACTS_DIR is bind-mounted at /workspace/artifacts; the host scenario reads these.
mkdir -p /workspace/artifacts 2>/dev/null || true
printf '%s' "$AI_ID" > /workspace/artifacts/ai-id.txt 2>/dev/null || true
printf '%s' "$STUDENT_UID" > /workspace/artifacts/student-uid.txt 2>/dev/null || true

echo "setup: done"
