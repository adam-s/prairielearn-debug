#!/usr/bin/env bash
#
# setup.sh — issue-669 (Incorrect assessment instance duration for Exam?)
#
# This journey is ALREADY-RESOLVED on current master, reproduced/verified at the
# SQL layer (the duration computation in close_assessment_instance), NOT through
# the browser. There is no per-run DB seeding to do for the scenario itself —
# the proof is a self-contained SQL slice plus a PL-idiom vitest regression test.
#
# Artifacts of the empirical work (run against the warm pl-issue-669 container):
#   * journeys/issue-669/slice-duration.sql
#       crafts Exam + Homework instances with KNOWN event timelines and runs the
#       verbatim close_assessment_instance duration computation, comparing it to
#       the true wall-clock span. Result: current code is correct (no doubling).
#       Run: docker exec -i pl-issue-669 psql -U postgres -d prairielearn_issue_669 \
#              < journeys/issue-669/slice-duration.sql
#   * apps/prairielearn/src/tests/examDurationNoDoubling.test.ts (+ .test.sql)
#       PL-idiom regression test (in the worktree) driving the real
#       gradeAssessmentInstance({ close: true }) path; GREEN on master, RED when
#       the recompute-and-replace is toggled to add (re-creating the #669 bug).
#       Run: PL_HOST_PORT=3013 ./scripts/run-pl-tests.sh --issue 669 \
#              apps/prairielearn/src/tests/examDurationNoDoubling.test.ts
#
set -euo pipefail
echo "setup: issue-669 is verified at the SQL/test layer; no scenario seeding required."
echo "setup: done"
