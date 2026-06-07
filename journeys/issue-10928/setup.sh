#!/usr/bin/env bash
#
# setup.sh — issue-10928 (floating-point accumulation in point calculations).
#
# This bug is pure points-aggregation math at the SQL+TS storage boundary; it has
# no rendered surface of its own. It is reproduced empirically two ways, neither of
# which needs extra seeded browser state:
#
#   1. Arithmetic-layer slice in the live Postgres (the issue's exact numbers):
#        docker exec pl-issue-10928 psql -U postgres -d prairielearn_issue_10928 -tAc "
#          WITH pts(points) AS (VALUES (1.2::float8),(2::float8),(1.6::float8),
#            (1.2::float8),(2::float8),(1.6::float8),(0.4::float8))
#          SELECT sum(points) FROM (SELECT points FROM pts ORDER BY points DESC) o;"
#        -> 9.999999999999998   (should be 10)
#
#   2. End-to-end at the storage boundary (the regression test), which seeds its own
#      assessment + zone + instance via SQL and runs the real grading path:
#        ./scripts/run-pl-tests.sh --issue 10928 \
#          apps/prairielearn/src/lib/assessment-grading-points.test.ts
#        -> RED on base (stored max_points = 9.999999999999998), GREEN with the fix.
#
# No additional DB seeding is required here.
set -euo pipefail
echo "setup: issue-10928 needs no extra seed (repro is the SQL slice + the regression test)"
echo "setup: done"
