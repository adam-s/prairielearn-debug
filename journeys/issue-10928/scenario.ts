import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-10928 is a pure points-aggregation precision bug at the SQL+TS storage
// boundary (stored assessment_instances.points / max_points / score_perc drift),
// with NO rendered surface of its own — the display path already rounds via
// formatPoints. It is therefore reproduced empirically without the browser:
//
//   * arithmetic slice in the live Postgres (the issue's exact numbers), and
//   * an end-to-end regression test that runs the real grading path and asserts
//     the STORED totals with strict equality:
//       apps/prairielearn/src/lib/assessment-grading-points.test.ts
//       -> RED on base (max_points = 9.999999999999998), GREEN with the fix.
//
// This scenario is just a render-gated health check that the stack is serving.
test('boot health', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'home');
});
