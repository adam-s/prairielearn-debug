#!/usr/bin/env bash
#
# setup.sh — issue-13323 (rubric Save/Discard buttons).
#
# No extra DB seeding is needed: the empirical proof for this journey runs through
# PrairieLearn's own e2e Playwright harness, which provisions everything itself
# (student enrollment, a manual-grading assessment, a submission to grade):
#
#   apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts        (issue #1 — no full reload)
#   apps/prairielearn/src/tests/e2e/manualGradingRubricDiscard.spec.ts (issue #2 — Discard reverts text, NEW)
#
# Both are driven via:
#   PL_HOST_PORT=3012 ./scripts/run-pl-tests.sh --issue 13323 <spec>
#
set -euo pipefail
echo "setup: no extra seeding required (e2e specs self-provision)."
echo "setup: done"
