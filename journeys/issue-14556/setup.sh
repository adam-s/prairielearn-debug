#!/usr/bin/env bash
#
# setup.sh — issue-14556 reproduces at the SYNC-VALIDATION layer, not the browser.
#
# The bug is in PL's sync sharing validation (validateAssessmentSharedQuestions),
# so the smallest layer that exhibits it is PL's own vitest two-course sharing
# fixture, NOT a Playwright journey. No DB seeding is needed here: the regression
# test (apps/prairielearn/src/tests/questionSharing.test.ts) builds the whole
# scenario in-process —
#   - a "sharing course" with a question shared to the consuming course ONLY via a
#     sharing set (not sharePublicly/shareSourcePublicly), plus a publicly shared one;
#   - a "consuming course" whose assessment imports them via @sharing-course/<qid>
#     and is set shareSourcePublicly: true;
#   - syncs the consuming course with checkSharingOnSync on and inspects sync_errors.
#
# Run the empirical reproduction with:
#   PL_HOST_PORT=3011 ./scripts/run-pl-tests.sh --issue 14556 \
#     apps/prairielearn/src/tests/questionSharing.test.ts
#
set -euo pipefail
echo "setup: issue-14556 reproduces via vitest (sync-validation layer); no extra DB seeding required."
echo "setup: done"
