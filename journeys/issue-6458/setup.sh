#!/usr/bin/env bash
#
# setup.sh — seed a GROUP (team) assessment with a 2-member team and a started,
# shared team assessment instance, so we can demonstrate that editing the score
# affects the WHOLE team (issue #6458: no per-member score override exists).
#
# Runs inside the app container before the scenario. Idempotent: run-journey.sh
# starts from a fresh DB every time (exampleCourse + dev users pre-loaded).
#
set -euo pipefail
echo "setup: seeding group assessment + 2-member team + shared instance…"

PSQL=(psql -U postgres -d prairielearn_issue_6458 -v ON_ERROR_STOP=1 -q)

"${PSQL[@]}" <<'SQL'
-- Pick the exampleCourse group assessment (team_work = TRUE) in course_instance 1.
DO $$
DECLARE
  v_assessment_id bigint;
  v_team_config_id bigint;
  v_team_id bigint;
  v_u1 bigint;
  v_u2 bigint;
  v_ci_id bigint;
BEGIN
  SELECT a.id, a.course_instance_id
    INTO v_assessment_id, v_ci_id
  FROM assessments a
  WHERE a.team_work IS TRUE
  ORDER BY a.id
  LIMIT 1;

  IF v_assessment_id IS NULL THEN
    RAISE EXCEPTION 'no team_work assessment found in DB';
  END IF;

  -- Two distinct enrolled students.
  INSERT INTO users (uid, name, uin)
  VALUES ('member1@example.com', 'Group Member One', 'm1-6458')
  ON CONFLICT (uid) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_u1;

  INSERT INTO users (uid, name, uin)
  VALUES ('member2@example.com', 'Group Member Two', 'm2-6458')
  ON CONFLICT (uid) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_u2;

  -- Enroll both in the course instance.
  INSERT INTO enrollments (user_id, course_instance_id, status, first_joined_at)
  VALUES (v_u1, v_ci_id, 'joined', now()) ON CONFLICT (user_id, course_instance_id) DO NOTHING;
  INSERT INTO enrollments (user_id, course_instance_id, status, first_joined_at)
  VALUES (v_u2, v_ci_id, 'joined', now()) ON CONFLICT (user_id, course_instance_id) DO NOTHING;

  -- Team config for this assessment.
  SELECT id INTO v_team_config_id
  FROM team_configs
  WHERE assessment_id = v_assessment_id AND deleted_at IS NULL
  ORDER BY id LIMIT 1;

  IF v_team_config_id IS NULL THEN
    INSERT INTO team_configs (assessment_id, course_instance_id, minimum, maximum)
    VALUES (v_assessment_id, v_ci_id, 1, 5)
    RETURNING id INTO v_team_config_id;
  END IF;

  -- The team.
  SELECT id INTO v_team_id
  FROM teams
  WHERE team_config_id = v_team_config_id AND name = 'repro-team' AND deleted_at IS NULL
  LIMIT 1;

  IF v_team_id IS NULL THEN
    INSERT INTO teams (course_instance_id, team_config_id, name)
    VALUES (v_ci_id, v_team_config_id, 'repro-team')
    RETURNING id INTO v_team_id;
  END IF;

  -- Both students join the team.
  INSERT INTO team_users (team_id, user_id, team_config_id)
  VALUES (v_team_id, v_u1, v_team_config_id) ON CONFLICT DO NOTHING;
  INSERT INTO team_users (team_id, user_id, team_config_id)
  VALUES (v_team_id, v_u2, v_team_config_id) ON CONFLICT DO NOTHING;

  -- One shared team assessment instance (team_id set, user_id NULL — the XOR).
  IF NOT EXISTS (
    SELECT 1 FROM assessment_instances
    WHERE assessment_id = v_assessment_id AND team_id = v_team_id
  ) THEN
    INSERT INTO assessment_instances
      (assessment_id, team_id, number, open, points, score_perc, max_points, date)
    VALUES
      (v_assessment_id, v_team_id, 1, true, 5, 50, 10, now());
  END IF;

  RAISE NOTICE 'seeded: assessment_id=% team_id=% u1=% u2=%',
    v_assessment_id, v_team_id, v_u1, v_u2;
END $$;
SQL

# Emit the IDs the scenario needs (host reads them via the artifacts mount).
mkdir -p /workspace/artifacts
"${PSQL[@]}" -At <<'SQL' > /workspace/artifacts/ids.env
SELECT
  'CI_ID=' || a.course_instance_id || E'\n' ||
  'AID=' || ai.assessment_id || E'\n' ||
  'AI_ID=' || ai.id || E'\n' ||
  'TEAM_ID=' || ai.team_id
FROM assessment_instances ai
JOIN assessments a ON a.id = ai.assessment_id
WHERE a.team_work IS TRUE AND ai.team_id IS NOT NULL
ORDER BY ai.id LIMIT 1;
SQL
echo "setup: wrote ids.env:"; cat /workspace/artifacts/ids.env

echo "setup: done"
