#!/usr/bin/env bash
#
# setup.sh — issue-11411 ("Disable rubric" misleading wording).
#
# The bug is a rendered-string + missing-confirmation issue in the React
# component apps/prairielearn/src/components/RubricSettings.tsx. The empirical
# repro + regression test is a Playwright e2e spec
# (apps/prairielearn/src/tests/e2e/manualGradingRubricDisable.spec.ts) which is
# fully SELF-SEEDING via PL's e2e fixtures:
#   - each worker spins its own PL server + isolated DB
#   - a temp writable copy of testCourse is synced (QA 101 / Sp15)
#   - the spec creates the student, enrolls them, submits to
#     hw9-internalExternalManual / manualGrade/codeUpload, and grades it.
# So no DB seeding is required here for the regression test.
#
# This script only needs to leave testCourse usable for the harness scenario.ts
# boot health check (instructor dashboard render-gate). testCourse + dev users
# load on first boot, so there is nothing extra to seed.
set -euo pipefail
echo "setup: issue-11411 — no extra DB seeding required (e2e fixtures self-seed)."
echo "setup: done"
