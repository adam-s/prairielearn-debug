import { test, expect } from '@playwright/test';
import { setPersona, shot, resetSteps } from '@pldebug/dev-tools/journey';

// #14697 — an instructor hitting a missing/deleted assessment should get a standard
// error, not the student "Assessment unavailable" access-rules page.
const INSTRUCTOR_URL = '/pl/course_instance/1/instructor/assessment/99999999/settings';

test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const resp = await page.goto(INSTRUCTOR_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('domcontentloaded');
  const status = resp?.status();
  const hasStudentPage = (await page.getByText('Assessment unavailable').count()) > 0;
  console.log(`[14697] instructor route: http ${status} · shows student "Assessment unavailable" = ${hasStudentPage}`);
  await shot(page, 'instructor-denied', { fullPage: true });

  // After the fix: a standard error (404), NOT the student access-rules page.
  await expect(
    page.getByText('Assessment unavailable'),
    'instructor route should not show the student "Assessment unavailable" page',
  ).toHaveCount(0);
});
