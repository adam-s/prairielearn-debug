#!/usr/bin/env bash
#
# setup.sh — seed the issue's broken state. Runs inside the app container before
# the scenario. Idempotent: run-journey.sh starts from a fresh golden DB.
#
# Issue #3120 needs only the stock exampleCourse, which PrairieLearn loads on
# first boot: the "Exam 0" assessment (a multi-attempt auto-graded number-input
# question with decreasing per-attempt points) is enough to exhibit the penalty
# for re-submitting an identical wrong answer. No extra rows required.
#
# The PL-idiom regression test (apps/prairielearn/src/tests/duplicateSubmission.test.ts)
# uses the testCourse exam1-automaticTestSuite / partialCredit3 (autoPoints
# [13,13,8,0.5,0.1]) via helperServer, which seeds itself.
set -euo pipefail
echo "setup: no extra seeding needed (stock exampleCourse Exam 0)."
echo "setup: done"
