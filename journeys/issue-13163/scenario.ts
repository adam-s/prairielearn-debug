import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-13163: Manual grading "Next" button not properly redirecting.
//
// setup.sh seeds 5 ungraded submissions for assessment 16 / assessment question
// 214. Instance question 1002 has the MAXIMUM pseudo-random stable order, so it is
// the submission that triggers the bug: with "Skip graded submissions" UNCHECKED,
// clicking "Next" found no submission with a strictly greater stable order and
// redirected back to the assessment-question overview instead of advancing.
//
// Expected (fixed): "Next" advances to another instance question (wrapping around
// to a lower stable order).

const ASSESSMENT_PATH =
  '/pl/course_instance/1/instructor/assessment/16/manual_grading';
const MAX_ORDER_IQ = 1002;
const IQ_PATH = `${ASSESSMENT_PATH}/instance_question/${MAX_ORDER_IQ}`;

test('reproduce next-button redirect', async ({ page, context }) => {
  resetSteps();

  // Use admin (no effective-user emulation) so the dev user keeps full course +
  // course-instance (Student Data) permissions needed for manual grading.
  await setPersona(page, context, 'admin');

  // 1. Open the highest-stable-order ungraded submission.
  const r = await gotoRendered(page, IQ_PATH);
  expect(r.rendered, `grading page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'grading-panel-iq-1002');

  // 2. Uncheck "Skip graded submissions" (the condition from the issue).
  const skip = page.locator('#skip_graded_submissions[type=checkbox]');
  await expect(skip).toBeVisible();
  if (await skip.isChecked()) {
    await skip.uncheck();
  }
  await shot(page, 'skip-unchecked');

  // 3. Click "Next" and capture where we land.
  await Promise.all([
    page.waitForURL((u) => !u.pathname.endsWith(`/instance_question/${MAX_ORDER_IQ}`), {
      timeout: 15000,
    }).catch(() => {}),
    page.getByRole('button', { name: 'Next', exact: true }).click(),
  ]);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(500);

  const landed = new URL(page.url()).pathname;
  console.log(`[issue-13163] Next landed on: ${landed}`);
  await shot(page, 'after-next-click');

  // 4. Assert the FIXED behavior: we advanced to ANOTHER instance question,
  //    NOT back to the assessment-question overview.
  expect(
    landed,
    `Next should advance to another instance question, but landed on: ${landed}`,
  ).toMatch(/\/manual_grading\/instance_question\/\d+$/);
  expect(landed).not.toMatch(new RegExp(`/instance_question/${MAX_ORDER_IQ}$`));
});
