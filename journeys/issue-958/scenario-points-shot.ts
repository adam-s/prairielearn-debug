import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Render-gate + screenshot the student's assessment-instance overview "Total
// points" panel (the same surface the PR's before/after screenshots use). Used
// to capture the regrade BEFORE (stale points) and AFTER (corrected points).
const CI = process.env.PL_COURSE_INSTANCE ?? '1';
const AI_ID = process.env.PL_AI_ID ?? '1';
const VARIANT = process.env.PL_VARIANT ?? 'fixed';
const SHOT_NAME = process.env.PL_SHOT_NAME ?? 'points';
const STUDENT_UID = process.env.PL_STUDENT_UID ?? 'regrade-evidence-student@example.com';
const NO_CREDIT_DATE = '2022-06-01T00:00:01Z';

test('points shot', async ({ page, context }) => {
  resetSteps();
  const base = process.env.PL_BASE_URL ?? 'http://127.0.0.1:3011';
  const host = new URL(base).hostname;

  await setPersona(page, context, 'admin');
  await context.addCookies([
    { name: 'pl_test_date', value: NO_CREDIT_DATE, domain: host, path: '/' },
    { name: 'pl2_requested_uid', value: STUDENT_UID, domain: host, path: '/' },
  ]);

  const r = await gotoRendered(page, `/pl/course_instance/${CI}/assessment_instance/${AI_ID}`);
  expect(r.rendered, `instance overview did not render: ${r.reason}`).toBe(true);
  // Render-gate on the Total points label being present.
  await expect(page.locator('text=/Total points/i').first()).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(800);
  await shot(page, `${VARIANT}-${SHOT_NAME}`, { fullPage: true });
});
