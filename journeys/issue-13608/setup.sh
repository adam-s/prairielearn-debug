#!/usr/bin/env bash
#
# setup.sh — seed issue-13608 broken state: an open, course-caused issue tied to
# an assessment that has been SOFT-DELETED and whose assessment_set_id is NULL
# (the post-delete state, after sync cleans up the now-unused implicit set).
#
# The instructorIssues `select_issues` query builds the `assessment` JSONB from the
# issue's persistent assessment_id FK (soft-delete does NOT null it) and joins
# assessment_sets; with a NULL assessment_set_id the join yields NULL label+color,
# which the non-nullable Zod row schema rejects -> the whole Issues page 500s.
#
# Idempotent: run-journey.sh resets the DB from the golden template every run, but
# we still guard against duplicate rows.
set -euo pipefail
echo "setup: seeding issue-13608 broken state…"

DB="prairielearn_issue_13608"
psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 <<'SQL'
-- Pick the exampleCourse (course id 1) and one of its assessments + a question
-- that belongs to that assessment, so we can attach a course-caused issue to it.
DO $$
DECLARE
  v_course_id   bigint;
  v_ci_id       bigint;
  v_assess_id   bigint;
  v_question_id bigint;
  v_user_id     bigint;
  v_existing    bigint;
BEGIN
  SELECT c.id INTO v_course_id FROM courses c
   WHERE c.deleted_at IS NULL ORDER BY c.id LIMIT 1;
  IF v_course_id IS NULL THEN
    RAISE EXCEPTION 'no course loaded — load-course.sh must run first';
  END IF;

  -- An assessment in that course (via its course instance) that has at least one
  -- question, so the issue is realistically tied to assessment + question.
  SELECT a.id, a.course_instance_id, aq.question_id
    INTO v_assess_id, v_ci_id, v_question_id
    FROM assessments a
    JOIN course_instances ci ON ci.id = a.course_instance_id
    JOIN assessment_questions aq ON aq.assessment_id = a.id
   WHERE ci.course_id = v_course_id
     AND a.deleted_at IS NULL
     AND aq.deleted_at IS NULL
   ORDER BY a.id
   LIMIT 1;
  IF v_assess_id IS NULL THEN
    RAISE EXCEPTION 'no assessment+question found in course %', v_course_id;
  END IF;

  SELECT u.id INTO v_user_id FROM users u ORDER BY u.id LIMIT 1;

  -- Insert one open, course-caused issue tied to that assessment + question,
  -- unless we already added it (idempotency guard on a marker message).
  SELECT i.id INTO v_existing FROM issues i
   WHERE i.course_id = v_course_id
     AND i.student_message = 'issue-13608 repro: deleted-assessment issue';
  IF v_existing IS NULL THEN
    INSERT INTO issues
      (course_id, course_instance_id, assessment_id, question_id,
       user_id, authn_user_id, course_caused, manually_reported, open,
       student_message, date)
    VALUES
      (v_course_id, v_ci_id, v_assess_id, v_question_id,
       v_user_id, v_user_id, TRUE, TRUE, TRUE,
       'issue-13608 repro: deleted-assessment issue', now());
    RAISE NOTICE 'inserted issue tied to assessment %', v_assess_id;
  ELSE
    RAISE NOTICE 'repro issue already present (id %)', v_existing;
  END IF;

  -- Now SOFT-DELETE that assessment and NULL its assessment_set_id, exactly the
  -- state PrairieLearn reaches after deleting an assessment whose `set` was not in
  -- infoCourse.json (the implicit set becomes unused and is removed by sync, and
  -- the assessments_assessment_set_id_fkey is ON DELETE SET NULL).
  UPDATE assessments
     SET deleted_at = now(),
         assessment_set_id = NULL
   WHERE id = v_assess_id;
  RAISE NOTICE 'soft-deleted assessment % and nulled its assessment_set_id', v_assess_id;
END $$;

-- Show the resulting broken row the Issues query will read.
SELECT i.id AS issue_id, i.assessment_id, a.deleted_at, a.assessment_set_id,
       (aset.abbreviation || a.number) AS label, aset.color
  FROM issues i
  LEFT JOIN assessments a ON a.id = i.assessment_id
  LEFT JOIN assessment_sets aset ON aset.id = a.assessment_set_id
 WHERE i.student_message = 'issue-13608 repro: deleted-assessment issue';
SQL

echo "setup: done (issue tied to a soft-deleted, set-less assessment)"
