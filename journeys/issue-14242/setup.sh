#!/usr/bin/env bash
#
# setup.sh — seed issue-14242's broken state inside the warm app container.
#
# Bug: a publicly-shared ASSESSMENT in a NON-publicly-shared course instance.
# Opening /pl/public/course_instance/<ci>/assessment/<a>/questions 404s, because
# authzPublicCourseOrInstance.tsx unconditionally requires the whole CI to be
# publicly shared (L71-73), even though the assessment page enforces its own
# per-assessment sharing check.
#
# We use the bundled exampleCourse (already loaded into the golden DB on first
# boot). example_course=true means no sharing_name is required by the middleware,
# so the ONLY thing standing between us and the page is the CI-share check — which
# is exactly the bug. We:
#   1. enable the `question-sharing` feature for the example course,
#   2. leave the course instance NOT publicly shared (the bug precondition),
#   3. mark ONE assessment publicly shared,
#   4. write the chosen ids to the mounted artifacts dir for scenario.ts.
#
set -euo pipefail

DB="prairielearn_issue_14242"
PSQL=(psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -tAc)

echo "setup: seeding issue-14242 state…"

# 1. The example course (example_course = true), with its institution.
COURSE_ID="$("${PSQL[@]}" "SELECT id FROM courses WHERE example_course = true ORDER BY id LIMIT 1")"
INSTITUTION_ID="$("${PSQL[@]}" "SELECT institution_id FROM courses WHERE id = ${COURSE_ID}")"
echo "  course_id=${COURSE_ID} institution_id=${INSTITUTION_ID}"

# 2. A course instance in that course — kept NOT publicly shared (the precondition).
CI_ID="$("${PSQL[@]}" "SELECT id FROM course_instances WHERE course_id = ${COURSE_ID} AND deleted_at IS NULL ORDER BY id LIMIT 1")"
psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -c \
  "UPDATE course_instances SET share_source_publicly = false WHERE id = ${CI_ID}" >/dev/null
echo "  course_instance_id=${CI_ID} (share_source_publicly = FALSE — bug precondition)"

# 3. Mark ONE assessment in that CI publicly shared.
ASSESSMENT_ID="$("${PSQL[@]}" "SELECT id FROM assessments WHERE course_instance_id = ${CI_ID} AND deleted_at IS NULL ORDER BY id LIMIT 1")"
psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -c \
  "UPDATE assessments SET share_source_publicly = true WHERE id = ${ASSESSMENT_ID}" >/dev/null
ASSESSMENT_TID="$("${PSQL[@]}" "SELECT tid FROM assessments WHERE id = ${ASSESSMENT_ID}")"
echo "  assessment_id=${ASSESSMENT_ID} tid=${ASSESSMENT_TID} (share_source_publicly = TRUE)"

# 4. Enable the question-sharing feature for the course (feature_grants).
#    NB: the table CHECK forbids course_id set with institution_id NULL — set both.
psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 -c "
  INSERT INTO feature_grants (name, enabled, institution_id, course_id, course_instance_id, user_id)
  VALUES ('question-sharing', true, ${INSTITUTION_ID}, ${COURSE_ID}, NULL, NULL)
  ON CONFLICT (name, institution_id, course_id, course_instance_id, user_id)
  DO UPDATE SET enabled = EXCLUDED.enabled;" >/dev/null
echo "  question-sharing feature ENABLED for course ${COURSE_ID}"

# 5. Hand the ids to the host-side scenario via the mounted artifacts dir.
mkdir -p /workspace/artifacts
cat > /workspace/artifacts/ids.json <<JSON
{
  "course_id": "${COURSE_ID}",
  "course_instance_id": "${CI_ID}",
  "assessment_id": "${ASSESSMENT_ID}",
  "assessment_tid": "${ASSESSMENT_TID}"
}
JSON
echo "  wrote /workspace/artifacts/ids.json"

# Sanity print of resulting state.
echo "setup: resulting flags —"
psql -U postgres -d "$DB" -c "
  SELECT ci.id AS ci_id, ci.share_source_publicly AS ci_public,
         a.id AS a_id, a.tid, a.share_source_publicly AS a_public
  FROM course_instances ci JOIN assessments a ON a.course_instance_id = ci.id
  WHERE ci.id = ${CI_ID} AND a.id = ${ASSESSMENT_ID};"

echo "setup: done"
