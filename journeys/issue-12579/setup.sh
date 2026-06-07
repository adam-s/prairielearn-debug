#!/usr/bin/env bash
#
# setup.sh — seed the issue-12579 leak state (legacy access-control path).
#
# Reproduces the CBTF grace-period score leak described in the issue: a student
# finishes a PrairieTest exam, the reservation is ended, but PrairieLearn keeps
# them in `mode: Exam` for ~30 min. During that window no allowAccess rule
# matches, the assessment falls back to default authz, and the closed exam's
# score is shown even though every rule sets showClosedAssessmentScore: false.
#
# We use exampleCourse exam id 6 (exam/instantFeedbackPrairieTest), a real
# PrairieTest-linked exam. We rewrite its access rules to the issue's exact
# allowAccess pair, then seed a CLOSED assessment instance with a score for a
# real student. scenario.ts then views it as that student in Exam mode (via the
# `pl_test_mode=Exam` dev override — the established unit-test mechanism) to
# reproduce the leak without needing live PrairieTest infrastructure.
#
# Idempotent: run-journey.sh starts from a fresh golden DB each run.
set -euo pipefail
echo "setup: seeding issue-12579 grace-period leak state…"

DB=prairielearn_issue_12579
ASSESSMENT_ID=6   # exam/instantFeedbackPrairieTest (PrairieTest-linked exam)

psql -v ON_ERROR_STOP=1 -h localhost -U postgres -d "$DB" <<SQL
-- 1. A real student (distinct from the dev admin) we emulate via pl2_requested_uid.
INSERT INTO users (uid, name, uin, institution_id)
VALUES ('student@example.com', 'Student User', '111111111',
        (SELECT id FROM institutions ORDER BY id LIMIT 1))
ON CONFLICT (uid) DO NOTHING;

-- 2. Enroll that student in the course instance.
INSERT INTO enrollments (user_id, course_instance_id, status, first_joined_at)
SELECT u.id, 1, 'joined', now()
FROM users u
WHERE u.uid = 'student@example.com'
ON CONFLICT (user_id, course_instance_id) DO NOTHING;

-- 3. Rewrite assessment $ASSESSMENT_ID's access rules to the issue's allowAccess:
--    Rule 1: Exam mode, gated on a PrairieTest examUuid, hide closed + score.
--    Rule 2: active:false fallback (no mode, no examUuid), hide closed + score.
DELETE FROM assessment_access_rules WHERE assessment_id = $ASSESSMENT_ID;

INSERT INTO assessment_access_rules
  (assessment_id, number, mode, exam_uuid, credit, active,
   show_closed_assessment, show_closed_assessment_score)
VALUES
  ($ASSESSMENT_ID, 1, 'Exam', 'a1b2c3d4-e5f6-4708-9a0b-1c2d3e4f5a6b', 100, TRUE,
   FALSE, FALSE),
  ($ASSESSMENT_ID, 2, NULL, NULL, NULL, FALSE,
   FALSE, FALSE);
-- Note: no pt_reservations row exists for that examUuid, so during the grace
-- period (Exam mode, no active reservation) NEITHER rule matches — exactly the
-- issue's scenario.

-- 4. Seed a CLOSED assessment instance for the student WITH a score (the value
--    that must stay hidden). points/score_perc are the leaked numbers.
INSERT INTO assessment_instances
  (assessment_id, user_id, mode, number, open, date, closed_at,
   points, max_points, score_perc, auto_close, include_in_statistics)
SELECT
  $ASSESSMENT_ID, u.id, 'Exam', 1, FALSE, now() - interval '1 hour',
  now() - interval '20 minutes', 87, 100, 87, TRUE, TRUE
FROM users u
WHERE u.uid = 'student@example.com'
  AND NOT EXISTS (
    SELECT 1 FROM assessment_instances ai
    WHERE ai.assessment_id = $ASSESSMENT_ID AND ai.user_id = u.id
  );
SQL

echo "setup: assessment $ASSESSMENT_ID reconfigured; closed instance (score 87%) seeded for student@example.com"
echo "setup: done"
