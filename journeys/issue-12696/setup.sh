#!/usr/bin/env bash
#
# setup.sh — seed the broken state for issue-12696 (invalid mailto links).
#
# We need one *course-level* issue (course_instance_id IS NULL → the page shows
# the reporter's mailto link without student-data gating) whose reporter has a
# uid containing a URL-reserved character ('#'). The current code interpolates
# that uid raw into the `mailto:` href, so the '#' starts a URL fragment and the
# subject/body are dropped — a malformed link.
#
# Idempotent: run-journey.sh starts from a fresh DB every time, but we still
# guard with WHERE NOT EXISTS so reruns are safe.
set -euo pipefail
echo "setup: seeding adversarial-uid issue…"

# The app's DB is prairielearn_<lowercased CONDUCTOR_WORKSPACE_NAME> (see
# pl-entrypoint.sh). Default to that; the bare `postgres` DB has no course rows.
SUF="$(printf '%s' "${CONDUCTOR_WORKSPACE_NAME:-}" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9_]/_/g' | cut -c1-50)"
DB="prairielearn_${SUF:-default}"
echo "setup: target DB = ${DB}"

PSQL=(psql -v ON_ERROR_STOP=1 -h localhost -U postgres -d "${DB}")
if ! "${PSQL[@]}" -c 'SELECT 1' >/dev/null 2>&1; then
  PSQL=(psql -v ON_ERROR_STOP=1 -h postgres -U postgres -d "${DB}")
fi

"${PSQL[@]}" <<'SQL'
-- A reporter whose UID contains a URL-reserved character.
INSERT INTO users (uid, name, email, institution_id)
SELECT 'hax#er@example.com', 'Hax Er', 'hax#er@example.com',
       (SELECT id FROM institutions ORDER BY id LIMIT 1)
WHERE NOT EXISTS (SELECT 1 FROM users WHERE uid = 'hax#er@example.com');

-- A course-level, course-caused, OPEN issue from that reporter on course 1.
-- course_instance_id NULL → instructorIssues renders the reporter mailto link.
INSERT INTO issues
  (course_id, course_instance_id, question_id, instance_question_id,
   variant_id, user_id, authn_user_id, course_caused, open,
   manually_reported, student_message, instructor_message, date)
SELECT
  1, NULL,
  (SELECT id FROM questions WHERE course_id = 1 ORDER BY id LIMIT 1),
  NULL, NULL,
  (SELECT id FROM users WHERE uid = 'hax#er@example.com'),
  (SELECT id FROM users WHERE uid = 'hax#er@example.com'),
  true, true, true,
  'Adversarial-uid repro for #12696', NULL, now()
WHERE NOT EXISTS (
  SELECT 1 FROM issues WHERE student_message = 'Adversarial-uid repro for #12696'
);
SQL

echo "setup: done"
