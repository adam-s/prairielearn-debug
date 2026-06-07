#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state.
#
# This bug lives in the deferred (assessment-close) grading path, which is the
# smallest layer that exhibits it. Rather than a browser journey, the empirical
# reproduction is a PL-idiom vitest integration test that boots PL's own server +
# DB, drives the exact HTTP flow, and reads the resulting score from the DB:
#
#   apps/prairielearn/src/tests/realTimeGradingLastValid.test.ts
#
# It uses the bundled testCourse assessment `exam8-disableRealTimeGrading`
# (allowRealTimeGrading: false) and the `partialCredit1` question (score == the
# submitted percentage; correct answer is a plain "100"; a non-numeric value
# yields an *invalid*, non-gradable submission). No extra seeding is required —
# the test drives start/save/save/finish itself.
#
# Run it with:
#   PL_HOST_PORT=3011 ./scripts/run-pl-tests.sh --issue 3878 \
#       apps/prairielearn/src/tests/realTimeGradingLastValid.test.ts
#
set -euo pipefail
echo "setup: nothing to seed — reproduction is the vitest test (see comment above)."
echo "setup: done"
