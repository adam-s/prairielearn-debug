// issue-13323 — rubric Save/Discard buttons.
//
// This journey's empirical reproduction does NOT use this generic browser scenario.
// The bug lives in a manual-grading flow (instructor opens rubric settings, edits a
// text input, clicks Discard) that PrairieLearn's own e2e harness already provisions.
// Driving it through PL's Playwright e2e suite is the smallest reliable layer and
// produces the maintainer-trusted regression test directly.
//
// The real reproduction / proof lives in:
//   apps/prairielearn/src/tests/e2e/manualGradingRubricDiscard.spec.ts   (NEW — issue #2)
//   apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts          (existing — issue #1)
//
// Run them (warm container) with:
//   PL_HOST_PORT=3012 ./scripts/run-pl-tests.sh --issue 13323 \
//     apps/prairielearn/src/tests/e2e/manualGradingRubricDiscard.spec.ts
//
// The Discard spec writes before/after rubric-panel screenshots to
// $PL_SHOT_DIR (mapped to /tmp/prairielearn-debug/issue-13323/screenshots/{before,after}/)
// when that env var is set:
//   - after/  : run on master            -> Discard reverts the edited textarea (GREEN)
//   - before/ : with the textarea toggled back to uncontrolled -> text NOT reverted (RED)
//
// Result: BOTH halves of #13323 are already resolved on current master.

import { expect, test } from '@playwright/test';
import { gotoRendered, resetSteps, setPersona, shot } from '@pldebug/dev-tools/journey';

test('rubric settings page renders (sanity)', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course_instance/1/instructor');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'starting-point');
});
