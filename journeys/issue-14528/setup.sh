#!/usr/bin/env bash
#
# setup.sh — seed the state issue #14528 needs, in the warm container's DB.
# Idempotent: run-journey resets from the golden template before this runs.
#
# What the bug needs (Manual Grading -> assessment-question table):
#   * the manual-grading homework reachable by a student TODAY
#     (exampleCourse ships it with an expired 2023 access window), so a student
#     can submit and the submission can then be graded.
#   * a staff member with Student Data Editor permission, so the "Tag for
#     grading -> Assign to: <grader>" option appears in the dropdown.
# The graded submission itself is produced through the real UI in scenario.ts.
#
set -euo pipefail
echo "setup: seeding state for issue-14528…"

DB=prairielearn_issue_14528
PSQL=(psql -v ON_ERROR_STOP=1 -h localhost -U postgres -d "$DB")

"${PSQL[@]}" <<'SQL'
-- 1. Open the manual-grading homework's access window so a student can submit today.
--    (assessment tid = 'homework/manualGrading' in exampleCourse / SectionA)
UPDATE assessment_access_rules ar
SET start_date = '2020-01-01T00:00:00Z',
    end_date   = '2099-01-01T00:00:00Z'
FROM assessments a
WHERE ar.assessment_id = a.id
  AND a.tid = 'homework/manualGrading';

-- 2. Ensure a dedicated grader staff user exists with Student Data Editor access
--    on course instance "SectionA" (course 1). This is who we assign to.
INSERT INTO users (uid, name, uin, institution_id)
VALUES ('grader-staff@example.com', 'Grader Staff', 'GRADER001', 1)
ON CONFLICT (uid) DO NOTHING;

WITH grader AS (
  SELECT id AS user_id FROM users WHERE uid = 'grader-staff@example.com'
),
cp AS (
  INSERT INTO course_permissions (user_id, course_id, course_role)
  SELECT user_id, 1, 'None' FROM grader
  ON CONFLICT (user_id, course_id) DO UPDATE SET course_role = course_permissions.course_role
  RETURNING id
)
INSERT INTO course_instance_permissions (course_permission_id, course_instance_id, course_instance_role)
SELECT cp.id, ci.id, 'Student Data Editor'
FROM cp
JOIN course_instances ci ON ci.short_name = 'SectionA' AND ci.course_id = 1
ON CONFLICT (course_permission_id, course_instance_id)
  DO UPDATE SET course_instance_role = 'Student Data Editor';
SQL

echo "setup: access window opened + grader staff ensured."
echo "setup: done"
