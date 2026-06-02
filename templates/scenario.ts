import { test, expect } from '@playwright/test';
import {
  setPersona,
  gotoRendered,
  shot,
  resetSteps,
} from '@pldebug/dev-tools/journey';

// Reproduce the issue. Use the helpers — they handle dev-mode auth, render-gating
// (never screenshot a blank/500), numbered screenshots, and socket-safe waits.
// Do NOT use networkidle: PL keeps a socket.io connection open so it never fires.

test('reproduce', async ({ page, context }) => {
  resetSteps();

  // 1. Pick the persona the bug affects (student | instructor | admin).
  //    setPersona does the dev login (/pl/dev_login) + effective-user cookies.
  await setPersona(page, context, 'instructor');

  // 2. Navigate to the affected page; bail loudly if it didn't render.
  const r = await gotoRendered(page, '/pl/course_instance/1/instructor');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'starting-point'); // → 01-starting-point.png

  // 3. Trigger the bug.
  // await page.getByRole('button', { name: 'Start' }).click();

  // 4. Capture the broken state.
  await shot(page, 'broken-state'); // → 02-broken-state.png

  // 5. Assert the FAILURE you expect to see (this should FAIL on a real repro,
  //    then PASS on the --variant after-fix run).
  // await expect(page.getByText('expected-correct-value')).toBeVisible();
});
