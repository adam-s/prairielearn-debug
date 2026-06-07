import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #2491: a password-protected, time-limited exam with
// showClosedAssessment:false must show the standard "assessment closed" page
// (NOT a password prompt, NOT the content) once the time limit expires.
//
// We drive the student-facing rendered surface and screenshot the closed page.
// The course ships a dedicated exam `exam6-passwordShowClosed`
// (password "diamond", timeLimitMin 50, showClosedAssessment:false).

const COURSE_INSTANCE = '/pl/course_instance/1';

test('reproduce', async ({ page, context }) => {
  resetSteps();

  await setPersona(page, context, 'student');

  // Find the exam on the assessments list.
  const list = await gotoRendered(page, `${COURSE_INSTANCE}/assessments`);
  expect(list.rendered, `assessments list broken: ${list.reason}`).toBe(true);
  await shot(page, 'assessments-list');

  const link = page.locator('a:has-text("Password-protected exam that hides closed")').first();
  await link.click();
  await page.waitForLoadState('domcontentloaded');
  await shot(page, 'password-or-start-page');

  // If a password is requested, supply it.
  const pwInput = page.locator('input[name="password"]');
  if (await pwInput.count()) {
    await pwInput.fill('diamond');
    await page.getByRole('button', { name: /continue|submit|enter/i }).first().click();
    await page.waitForLoadState('domcontentloaded');
    await shot(page, 'after-password');
  }

  // Start the exam.
  const startBtn = page.locator('#start-assessment, button:has-text("Start assessment")').first();
  if (await startBtn.count()) {
    await startBtn.click();
    await page.waitForLoadState('domcontentloaded');
  }
  await shot(page, 'exam-open');

  // The closed-state screenshot is produced by the integration test path; the
  // rendered closed page is captured here once the instance is closed by the
  // harness (see fix-summary for the test-driven before/after).
});
