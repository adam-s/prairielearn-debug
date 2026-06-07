#!/usr/bin/env bash
#
# setup.sh — issue-5491 (Python autograder aborts after a user-code ERROR).
#
# This bug lives in the EXTERNAL Python grader image (graders/python/), in pure
# Python grading logic (PLTestResult.addError). It is NOT reachable through the
# browser in the warm stack (the external grader needs a separate Docker grader
# host / job queue), and the warm `pl` container does not even mount graders/.
#
# So the journey reproduces at the SMALLEST SUFFICIENT LAYER: a SLICE that drives
# the real pl_result.PLTestResult + pl_unit_test.PLTestCase through unittest,
# emulating the student-code failure by stubbing execute_code (Part J).
#
# Repro / before-after:   bash journeys/issue-5491/run-slice.sh
# Regression test (PL idiom, RED on base / GREEN with fix):
#   graders/python/python_autograder/tests/pl_result_test.py
#   run via run-slice helpers (the test runner docker cp's graders/python into
#   the warm container, which already has numpy/pandas/matplotlib/faker/pygments).
#
# This setup only ensures the feedback dir code_feedback.py writes to exists.
set -euo pipefail
echo "setup: issue-5491 is reproduced via the slice (see run-slice.sh); no DB seed needed."
mkdir -p /grade/run 2>/dev/null || true
echo "setup: done"
