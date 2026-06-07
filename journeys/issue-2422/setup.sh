#!/usr/bin/env bash
#
# setup.sh — issue-2422: discrimination plot mis-numbering with ungraded questions.
#
# The bug (upstream #2422, 2020) is in the per-question statistics data feeding the
# "Difficulty vs discrimination" scatter plot on the instructor assessment statistics
# page. The reported symptom: when some questions are *ungraded* at stats-compute time,
# the plot numbers points 1..num_graded instead of using each question's real number.
#
# We seed a deterministic state that exercises the plot's exact data source (the SQL
# `questions` BLOCK + the labels it feeds): an assessment with 5 questions where the
# even-numbered ones are "ungraded" (NULL stats / manual-only, never graded). We set
# the assessment_questions stats columns DIRECTLY so the repro does not depend on the
# heavy submit+manual-grade UI flow — the bug lives in how the rows are numbered, not
# in how the stats are computed.
#
# Idempotent: run-journey resets from the golden template (with exampleCourse loaded)
# before this runs.
set -euo pipefail
echo "setup: seeding graded+ungraded assessment for issue-2422…"

# This script runs INSIDE the warm PL container (docker exec). Postgres is local
# (Unix socket) and the live app DB is prairielearn_<journey_id>, not "postgres".
DB="${PGDATABASE:-prairielearn_issue_2422}"
PSQL=(psql -v ON_ERROR_STOP=1 -U postgres -d "$DB")

"${PSQL[@]}" <<'SQL'
-- Work inside the already-synced exampleCourse. Find its first course instance.
DO $$
DECLARE
  v_course_id    bigint;
  v_ci_id        bigint;
  v_aset_id      bigint;
  v_module_id    bigint;
  v_assessment_id bigint;
  v_zone_id      bigint;
  v_ag_id        bigint;
  v_topic_id     bigint;
  v_q_id         bigint;
  i              int;
  v_aq_id        bigint;
BEGIN
  SELECT id INTO v_course_id FROM courses WHERE deleted_at IS NULL ORDER BY id LIMIT 1;
  SELECT id INTO v_ci_id FROM course_instances WHERE course_id = v_course_id AND deleted_at IS NULL ORDER BY id LIMIT 1;
  SELECT id INTO v_aset_id FROM assessment_sets WHERE course_id = v_course_id ORDER BY id LIMIT 1;
  SELECT id INTO v_topic_id FROM topics WHERE course_id = v_course_id ORDER BY id LIMIT 1;
  -- The instructor assessments LIST page requires a non-null assessment_module; pick one.
  SELECT id INTO v_module_id FROM assessment_modules WHERE course_id = v_course_id ORDER BY id LIMIT 1;

  -- A clean throwaway assessment dedicated to this repro.
  DELETE FROM assessments WHERE tid = 'issue-2422-disc' AND course_instance_id = v_ci_id;
  INSERT INTO assessments (tid, title, type, number, assessment_set_id, assessment_module_id, course_instance_id, score_stat_number)
  VALUES ('issue-2422-disc', 'Issue 2422 discrimination repro', 'Exam', '2422', v_aset_id, v_module_id, v_ci_id, 10)
  RETURNING id INTO v_assessment_id;

  INSERT INTO zones (assessment_id, number, title) VALUES (v_assessment_id, 1, 'Zone 1')
  RETURNING id INTO v_zone_id;

  -- 5 questions. Each in its own alternative group (simple, no alternatives),
  -- so admin_assessment_question_number == aq.number for every question.
  FOR i IN 1..5 LOOP
    INSERT INTO alternative_groups (assessment_id, zone_id, number, number_choose)
    VALUES (v_assessment_id, v_zone_id, i, NULL)
    RETURNING id INTO v_ag_id;

    -- Reuse any real question from the course for the FK; the stats are what matter.
    SELECT id INTO v_q_id FROM questions
      WHERE course_id = v_course_id AND deleted_at IS NULL
      ORDER BY id OFFSET (i - 1) LIMIT 1;

    INSERT INTO assessment_questions
      (assessment_id, question_id, alternative_group_id, number, number_in_alternative_group,
       allow_real_time_grading,
       max_points, max_auto_points, max_manual_points,
       mean_question_score, discrimination)
    VALUES
      (v_assessment_id, v_q_id, v_ag_id, i, 1,
       TRUE,
       10, 10, 0,
       -- ODD questions are graded (have stats); EVEN questions are UNGRADED (NULL stats).
       CASE WHEN i % 2 = 1 THEN 50 + i * 5 ELSE NULL END,
       CASE WHEN i % 2 = 1 THEN 20 + i * 3 ELSE NULL END)
    RETURNING id INTO v_aq_id;
  END LOOP;

  RAISE NOTICE 'issue-2422: assessment % seeded (5 q: 1,3,5 graded; 2,4 ungraded)', v_assessment_id;
END $$;
SQL

echo "setup: done"
