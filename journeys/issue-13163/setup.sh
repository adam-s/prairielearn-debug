#!/usr/bin/env bash
#
# setup.sh — seed the broken state for issue-13163.
#
# We need several submitted, ungraded instance questions for ONE manually-graded
# assessment question, with deterministic instance-question ids chosen so that a
# known one (1002) has the MAXIMUM pseudo-random stable order
#   stable_order(id) = ((id % 21317) * 45989) % 3767
# Stable orders for 1001..1005:  1002=3034 (max), 1001=2249, 1005=1622, 1004=837, 1003=52
#
# With "Skip graded submissions" UNCHECKED, clicking "Next" from instance
# question 1002 (the max-order one) reproduces the bug: the pre-fix query finds
# no submission with a strictly greater stable order and redirects back to the
# assessment-question overview instead of advancing.
#
# Idempotent: run-journey starts from a fresh golden DB each time.
set -euo pipefail
echo "setup: seeding ungraded submissions for manual grading (issue-13163)…"

# Inside the app container Postgres is local (localhost:5432, user postgres).
DB="${PGDATABASE:-prairielearn_issue_13163}"

psql -h "${PGHOST:-localhost}" -p "${PGPORT:-5432}" -U "${PGUSER:-postgres}" -d "$DB" -v ON_ERROR_STOP=1 <<'SQL'
-- Assessment 16 = homework/manualGrading ; assessment_question 214 = demo/markdownEditorLivePreview (Manual) ; question_id 77.
INSERT INTO assessment_instances (id, number, assessment_id, user_id, date) VALUES
 (990001,1,16,1,now()),(990002,2,16,1,now()),(990003,3,16,1,now()),
 (990004,4,16,1,now()),(990005,5,16,1,now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO instance_questions
  (id, assessment_instance_id, assessment_question_id, requires_manual_grading, status, open) VALUES
 (1001,990001,214,true,'complete',true),
 (1002,990002,214,true,'complete',true),
 (1003,990003,214,true,'complete',true),
 (1004,990004,214,true,'complete',true),
 (1005,990005,214,true,'complete',true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO variants
  (id, variant_seed, authn_user_id, question_id, course_id, instance_question_id, number, user_id) VALUES
 (1001,'1',1,77,1,1001,1,1),(1002,'1',1,77,1,1002,1,1),(1003,'1',1,77,1,1003,1,1),
 (1004,'1',1,77,1,1004,1,1),(1005,'1',1,77,1,1005,1,1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO submissions (id, variant_id, auth_user_id) VALUES
 (1001,1001,1),(1002,1002,1),(1003,1003,1),(1004,1004,1),(1005,1005,1)
ON CONFLICT (id) DO NOTHING;

SELECT id, ((id % 21317) * 45989) % 3767 AS stable_order
FROM instance_questions WHERE id BETWEEN 1001 AND 1005 ORDER BY stable_order DESC;
SQL

echo "setup: done (instance question 1002 has the max stable order)"
