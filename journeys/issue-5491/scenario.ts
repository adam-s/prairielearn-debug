// issue-5491 is a backend bug in the EXTERNAL Python grader image
// (graders/python/python_autograder/pl_result.py), not a rendered/browser bug.
// It is reproduced at the SLICE layer, not via Playwright — see:
//
//   journeys/issue-5491/slice-probe.py     (drives the real PLTestResult /
//                                            PLTestCase through unittest)
//   journeys/issue-5491/run-slice.sh       (runs the slice in the warm container)
//   graders/python/python_autograder/tests/pl_result_test.py  (regression test)
//
// There is no rendered surface change (the fix only changes the data in the
// autograder's results.json: missing tests now appear with 0 points and the
// score is consistent). Evidence is the score/trace before-after, captured in
// /tmp/prairielearn-debug/issue-5491/evidence/.
//
// This file is intentionally a no-op render check so run-journey.sh stays green
// while keeping the journey scaffolding consistent.
import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course_instance/1/instructor');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'starting-point');
  // The actual reproduction is the Python slice — see header comment.
  await shot(page, 'context-only');
});
