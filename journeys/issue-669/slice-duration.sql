-- slice-duration.sql — isolate the close_assessment_instance duration computation
-- (apps/prairielearn/src/lib/assessment.sql, BLOCK close_assessment_instance) and
-- exercise it against a crafted Exam instance with a KNOWN event timeline.
--
-- Reproduces issue #669: "Incorrect assessment instance duration for Exam?"
-- Reporters saw duration ~= 2x the true elapsed (e.g. 13:00->13:45 = 45m shown as 1h31m).
--
-- We build a minimal FK chain, insert one Exam assessment_instance + N submissions at
-- controlled timestamps, then run the EXACT duration SQL and compare to true elapsed.

BEGIN;

-- ---- minimal FK chain ------------------------------------------------------
INSERT INTO courses (id, display_timezone, path)
  VALUES (9001, 'America/Chicago', '/tmp/slice-course')
  ON CONFLICT (id) DO NOTHING;

INSERT INTO course_instances (id, course_id, short_name, display_timezone, enrollment_code)
  VALUES (9001, 9001, 'Sl1', 'America/Chicago', 'SLICE0')
  ON CONFLICT (id) DO NOTHING;

INSERT INTO assessment_sets (id, course_id, abbreviation, name, heading, color, number)
  VALUES (9001, 9001, 'E', 'Exam', 'Exams', 'red1', 1)
  ON CONFLICT (id) DO NOTHING;

-- Exam assessment (type drives the duration branch)
INSERT INTO assessments (id, course_instance_id, assessment_set_id, type, tid, number)
  VALUES (9001, 9001, 9001, 'Exam', 'slice-exam', '1')
  ON CONFLICT (id) DO NOTHING;
-- Homework assessment (red-team sibling: 1-hour idle cap applies)
INSERT INTO assessments (id, course_instance_id, assessment_set_id, type, tid, number)
  VALUES (9002, 9001, 9001, 'Homework', 'slice-hw', '2')
  ON CONFLICT (id) DO NOTHING;

INSERT INTO questions (id, qid, course_id, type)
  VALUES (9001, 'slice-q', 9001, 'Calculation')
  ON CONFLICT (id) DO NOTHING;

INSERT INTO assessment_questions (id, assessment_id, question_id, allow_real_time_grading)
  VALUES (9001, 9001, 9001, TRUE)
  ON CONFLICT (id) DO NOTHING;
INSERT INTO assessment_questions (id, assessment_id, question_id, allow_real_time_grading)
  VALUES (9002, 9002, 9001, TRUE)
  ON CONFLICT (id) DO NOTHING;

-- helper: build a full instance with given start + submission-offset minutes,
-- then run the EXACT close_assessment_instance duration computation on it.
-- We parameterize via a temp table of scenarios.

CREATE TEMP TABLE scenarios (
  ai_id        bigint,
  assessment_id bigint,
  label        text,
  start_ts     timestamptz,
  sub_offsets_min numeric[]    -- minutes after start for each submission
) ON COMMIT DROP;

INSERT INTO scenarios VALUES
  -- Exam: start 13:00, submissions at +15, +30, +44, +45 (last event = 13:45). True elapsed = 45m.
  (10001, 9001, 'Exam 13:00->13:45 (true 45m)', '2024-01-01 13:00:00-06', ARRAY[15,30,44,45]),
  -- Exam: start, one submission 30m later, then idle 2h, then submission. True wall = 2h30m; "active" ~30m.
  (10002, 9001, 'Exam start, +30m, idle 2h, +150m (wall 2h30m)', '2024-01-02 09:00:00-06', ARRAY[30,150]),
  -- Exam: only the start event, no submissions. True elapsed = 0.
  (10003, 9001, 'Exam start only (true 0m)', '2024-01-03 10:00:00-06', ARRAY[]::numeric[]),
  -- Homework sibling: start, +30m, idle 2h, +150m. HW caps gaps >1h -> active ~30m.
  (10004, 9002, 'HW start, +30m, idle 2h, +150m (active 30m)', '2024-01-04 09:00:00-06', ARRAY[30,150]);

-- materialize assessment_instances (distinct number per assessment+user)
INSERT INTO assessment_instances (id, assessment_id, user_id, number, date, open)
  SELECT ai_id, assessment_id, 1,
         row_number() OVER (PARTITION BY assessment_id ORDER BY ai_id)::int,
         start_ts, TRUE
  FROM scenarios;

-- one instance_question per ai
INSERT INTO instance_questions (id, assessment_instance_id, assessment_question_id)
  SELECT ai_id, ai_id,
         CASE WHEN assessment_id = 9001 THEN 9001 ELSE 9002 END
  FROM scenarios;

-- one variant per ai (user_team_xor: must set user_id XOR team_id)
INSERT INTO variants (id, instance_question_id, question_id, course_id, authn_user_id, user_id, variant_seed, number)
  SELECT ai_id, ai_id, 9001, 9001, 1, 1, '1', 1 FROM scenarios;

-- submissions at the controlled offsets
INSERT INTO submissions (id, variant_id, date, auth_user_id)
  SELECT s.ai_id * 100 + ord,
         s.ai_id,
         s.start_ts + (off || ' minutes')::interval,
         1
  FROM scenarios s,
       LATERAL unnest(s.sub_offsets_min) WITH ORDINALITY AS u(off, ord);

COMMIT;

-- ---- run the EXACT duration computation (verbatim from close_assessment_instance) ----
\echo '=================================================================='
\echo 'CURRENT close_assessment_instance duration vs true elapsed:'
\echo '=================================================================='

SELECT
  sc.label,
  (SELECT max(d.date) - min(d.date) FROM (
      SELECT ai.date FROM assessment_instances ai WHERE ai.id = sc.ai_id
      UNION ALL
      SELECT s.date FROM submissions s
        JOIN variants v ON v.id = s.variant_id
        JOIN instance_questions iq ON iq.id = v.instance_question_id
       WHERE iq.assessment_instance_id = sc.ai_id
   ) d) AS true_wall_elapsed,
  -- VERBATIM current logic:
  (
    WITH
    all_dates AS (
      (SELECT ai.date FROM assessment_instances ai WHERE ai.id = sc.ai_id)
      UNION ALL
      (SELECT s.date FROM submissions s
         JOIN variants v ON v.id = s.variant_id
         JOIN instance_questions iq ON iq.id = v.instance_question_id
        WHERE iq.assessment_instance_id = sc.ai_id)
    ),
    all_gaps AS (
      SELECT date - lag(date) OVER (ORDER BY date) AS gap FROM all_dates
    ),
    total_gap AS (
      SELECT sum(gap) AS duration
      FROM all_gaps
        JOIN assessment_instances ai ON ai.id = sc.ai_id
        JOIN assessments a ON a.id = ai.assessment_id
      WHERE a.type != 'Homework' OR gap < '1 hour'::interval
    )
    SELECT COALESCE((SELECT duration FROM total_gap), '0 seconds'::interval)
  ) AS computed_duration
FROM scenarios sc
ORDER BY sc.ai_id;
