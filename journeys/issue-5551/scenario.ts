import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-5551 — "Throw an error if extra params are passed to a database query".
//
// This is a PURE LOGIC bug in the @prairielearn/postgres query wrapper
// (paramsToArray, packages/postgres/src/pool.ts) — it has NO rendered surface.
// The real, empirical repro is at the smallest layer that exhibits it:
//
//   * Slice layer (no DB):  node journeys/issue-5551/slice-probe.mjs
//   * Unit layer (real DB): PL_HOST_PORT=3011 ./scripts/run-pl-tests.sh \
//                             --issue 5551 packages/postgres/src/pool.test.ts
//
// Outcome: the requested behavior is ALREADY present on current master
// (resolved by upstream PR #9841; enabled in dev mode + tests). There is no
// browser-observable failure to capture. This scenario only render-gates an
// instructor page to confirm the warm stack is healthy — it is NOT the repro.
test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const r = await gotoRendered(page, '/pl/course_instance/1/instructor');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'starting-point');

  // No bug to trigger in the browser — see slice-probe.mjs / pool.test.ts for
  // the actual empirical repro of the param-handling behavior.
  await shot(page, 'broken-state');
});
