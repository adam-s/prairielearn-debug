-- repro.sql — empirical slice for issue #11060.
-- "Deleted student instances still count towards statistics."
--
-- Drives the REAL stats machinery from apps/prairielearn/src/lib/assessment.sql:
--   * gate  : select_assessment_needs_statistics_update  (the EXISTS check)
--   * update: update_assessment_statistics               (recompute)
-- against crafted state, printing real numbers before vs. after deletion.
--
-- Run inside the container against the journey DB.
\set ON_ERROR_STOP on
\set QUIET on
\pset pager off
BEGIN;

\echo '=== 11060 SLICE: seed assessment + 2 student instances (scores 40, 80) ==='

INSERT INTO assessments
  (tid, course_instance_id, type, number, title, assessment_set_id, statistics_last_updated_at)
SELECT 'repro_11060', 1, 'Homework', '999', 'Repro 11060',
       (SELECT id FROM assessment_sets
          WHERE course_id = (SELECT course_id FROM course_instances WHERE id = 1) LIMIT 1),
       now() - interval '100 years'
RETURNING id AS assessment_id \gset

INSERT INTO users (uid, name, uin) VALUES ('repro_s1_11060@example.com', 'Repro S1', 'r1100001')
RETURNING id AS u1 \gset
INSERT INTO users (uid, name, uin) VALUES ('repro_s2_11060@example.com', 'Repro S2', 'r1100002')
RETURNING id AS u2 \gset

INSERT INTO enrollments (user_id, course_instance_id, first_joined_at)
VALUES (:u1, 1, now()), (:u2, 1, now());

INSERT INTO assessment_instances
  (assessment_id, user_id, auth_user_id, number, score_perc, points, max_points,
   include_in_statistics, date, modified_at, open)
VALUES
  (:assessment_id, :u1, :u1, 1, 40, 4, 10, true, now(), now(), false),
  (:assessment_id, :u2, :u2, 2, 80, 8, 10, true, now(), now(), false);

\echo '--- gate BEFORE first compute (expect t: instances modified after sentinel) ---'
SELECT EXISTS (
  SELECT 1 FROM assessment_instances ai
  WHERE ai.assessment_id = :assessment_id
    AND ai.modified_at > (SELECT statistics_last_updated_at FROM assessments WHERE id = :assessment_id) - interval '1 minute'
) AS needs_statistics_update;

\echo '--- run update_assessment_statistics (the real recompute) ---'
-- This is the exact body of BLOCK update_assessment_statistics, scoped to our assessment.
WITH
  student_assessment_scores AS (
    SELECT max(ai.score_perc) AS score_perc
    FROM assessment_instances AS ai
      JOIN assessments AS a ON (a.id = ai.assessment_id)
      LEFT JOIN teams AS g ON (g.id = ai.team_id AND g.deleted_at IS NULL)
      LEFT JOIN team_users AS gu ON (gu.team_id = g.id)
      JOIN users AS u ON (u.id = COALESCE(ai.user_id, gu.user_id))
      JOIN enrollments AS e ON (e.user_id = u.id AND e.course_instance_id = a.course_instance_id)
    WHERE a.id = :assessment_id AND ai.include_in_statistics
    GROUP BY u.id
  ),
  score_stats AS (
    SELECT count(score_perc) AS number,
           coalesce(avg(score_perc), 0) AS mean
    FROM student_assessment_scores
  )
UPDATE assessments AS a
SET statistics_last_updated_at = now(),
    score_stat_number = score_stats.number,
    score_stat_mean = score_stats.mean
FROM score_stats
WHERE a.id = :assessment_id;

\echo '>>> STATS AFTER COMPUTE (2 students): expect number=2, mean=60'
SELECT score_stat_number, round(score_stat_mean::numeric, 1) AS score_stat_mean
FROM assessments WHERE id = :assessment_id;

\echo ''
\echo '=== DELETE ALL student instances (hard DELETE, as the app does) ==='
DELETE FROM assessment_instances WHERE assessment_id = :assessment_id;
SELECT count(*) AS remaining_instances FROM assessment_instances WHERE assessment_id = :assessment_id;

\echo '--- gate AFTER deletion (BUG: expect f -> stats will NEVER be recomputed) ---'
SELECT EXISTS (
  SELECT 1 FROM assessment_instances ai
  WHERE ai.assessment_id = :assessment_id
    AND ai.modified_at > (SELECT statistics_last_updated_at FROM assessments WHERE id = :assessment_id) - interval '1 minute'
) AS needs_statistics_update;

\echo '>>> STATS STILL SHOWN ON ASSESSMENTS PAGE (STALE BUG): number/mean unchanged from 2 deleted students'
SELECT score_stat_number, round(score_stat_mean::numeric, 1) AS score_stat_mean
FROM assessments WHERE id = :assessment_id;

\echo ''
\echo '=== what stats SHOULD be after deletion (recompute over 0 remaining): number=0, mean=0 ==='
WITH
  student_assessment_scores AS (
    SELECT max(ai.score_perc) AS score_perc
    FROM assessment_instances AS ai
      JOIN assessments AS a ON (a.id = ai.assessment_id)
      JOIN users AS u ON (u.id = ai.user_id)
      JOIN enrollments AS e ON (e.user_id = u.id AND e.course_instance_id = a.course_instance_id)
    WHERE a.id = :assessment_id AND ai.include_in_statistics
    GROUP BY u.id
  )
SELECT count(score_perc) AS correct_number, coalesce(round(avg(score_perc)::numeric,1),0) AS correct_mean
FROM student_assessment_scores;

ROLLBACK;
