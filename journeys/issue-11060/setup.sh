#!/usr/bin/env bash
# setup.sh — seed an assessment with 2 student instances and COMPUTED stats
# (number=2, mean=60). The scenario then deletes the instances at the DB level
# and renders the instructor assessments page in two states:
#   BEFORE fix: stats NOT recomputed -> page shows stale "2" + mean bar (the bug)
#   AFTER  fix: stats recomputed      -> page shows "0" / "—"
# Idempotent: run-journey resets to the golden DB each run.
set -euo pipefail
DB=prairielearn_issue_11060
PSQL="psql -h localhost -U postgres -d $DB -v ON_ERROR_STOP=1 -X -q"

echo "setup: seeding assessment + 2 instances + computed stats (issue-11060)…"

$PSQL <<'SQL'
-- Clean any prior repro rows (idempotent across reruns within a warm DB).
DELETE FROM assessments WHERE tid = 'repro_11060';

INSERT INTO assessments
  (tid, course_instance_id, type, number, title, assessment_set_id, assessment_module_id,
   statistics_last_updated_at, score_stat_number, score_stat_mean,
   score_stat_hist, score_stat_min, score_stat_max, score_stat_median, score_stat_std)
SELECT 'repro_11060', 1, 'Homework', '999', 'Repro 11060 (deleted-instance stats)',
   (SELECT id FROM assessment_sets WHERE course_id=(SELECT course_id FROM course_instances WHERE id=1) LIMIT 1),
   (SELECT id FROM assessment_modules WHERE course_id=(SELECT course_id FROM course_instances WHERE id=1) LIMIT 1),
   now(), 2, 60, ARRAY[0,0,0,1,0,0,0,0,1,0]::integer[], 40, 80, 60, 28
RETURNING id AS aid \gset

INSERT INTO users (uid,name,uin) VALUES ('repro_s1_11060@example.com','Repro S1','r1100001')
  ON CONFLICT (uid) DO UPDATE SET name=EXCLUDED.name RETURNING id AS u1 \gset
INSERT INTO users (uid,name,uin) VALUES ('repro_s2_11060@example.com','Repro S2','r1100002')
  ON CONFLICT (uid) DO UPDATE SET name=EXCLUDED.name RETURNING id AS u2 \gset

INSERT INTO enrollments (user_id,course_instance_id,first_joined_at)
  VALUES (:u1,1,now()),(:u2,1,now()) ON CONFLICT DO NOTHING;

INSERT INTO assessment_instances
  (assessment_id,user_id,auth_user_id,number,score_perc,points,max_points,include_in_statistics,date,modified_at,open)
VALUES (:aid,:u1,:u1,1,40,4,10,true,now()-interval '1 day',now()-interval '1 day',false),
       (:aid,:u2,:u2,2,80,8,10,true,now()-interval '1 day',now()-interval '1 day',false);

SELECT :aid AS seeded_assessment_id;
SQL

echo "setup: done."
