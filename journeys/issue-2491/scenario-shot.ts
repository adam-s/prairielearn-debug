import { test } from '@playwright/test';
import { setPersona, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Capture the student-facing rendered surface for issue #2491:
// a password-protected, time-limited exam with showClosedAssessment:false,
// after the time limit expires. The exam `examPwShowClosed` (password
// "diamond") was synced into the warm app's exampleCourse for this capture.
//
// VARIANT is read from env: "after-fix" (expect 403 closed page) or
// "before" (buggy baseline: 200 content page).

const BASE = process.env.PL_BASE ?? 'http://127.0.0.1:3012';
const VARIANT = process.env.SHOT_VARIANT ?? 'after-fix';
const CI = '/pl/course_instance/1';

test('closed-password-exam', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'student');

  // Set a test clock inside the access window, plus the assessment-password cookie
  // value the student would carry after entering "diamond" on /pl/password.
  // We instead enter the password via the UI to be faithful.
  await context.addCookies([
    { name: 'pl_test_date', value: '2000-01-19T00:00:01', domain: '127.0.0.1', path: '/' },
  ]);

  // Find the exam.
  await page.goto(`${BASE}${CI}/assessments`, { waitUntil: 'domcontentloaded' });
  await shot(page, `${VARIANT}-assessments-list`);
  await page.locator('a:has-text("hides closed assessments")').first().click();
  await page.waitForLoadState('domcontentloaded');

  // Enter password if prompted.
  const pw = page.locator('input[name="password"]');
  if (await pw.count()) {
    await pw.fill('diamond');
    await page.locator('button[type="submit"], button:has-text("Continue")').first().click();
    await page.waitForLoadState('domcontentloaded');
  }

  // Tick the honor-code pledge (required for Exams) so the Start button enables.
  const pledge = page.locator('#certify-pledge');
  if (await pledge.count()) {
    await pledge.check();
  }

  // Start the exam.
  const start = page.locator('#start-assessment, button:has-text("Start assessment")').first();
  if (await start.count()) {
    await start.click();
    await page.waitForLoadState('domcontentloaded');
  }
  const instanceUrl = page.url();
  await shot(page, `${VARIANT}-exam-open`);

  // Advance the clock past the time limit, then submit timeLimitFinish.
  await context.clearCookies({ name: 'pl_test_date' });
  await context.addCookies([
    { name: 'pl_test_date', value: '2000-01-19T12:00:01', domain: '127.0.0.1', path: '/' },
  ]);
  const csrf = await page.locator('span#test_csrf_token').first().textContent().catch(() => null);
  if (csrf) {
    await page.evaluate(
      async ({ url, token }) => {
        const body = new URLSearchParams({ __action: 'timeLimitFinish', __csrf_token: token });
        await fetch(url, { method: 'POST', body, headers: { 'content-type': 'application/x-www-form-urlencoded' }, redirect: 'manual' });
      },
      { url: instanceUrl, token: csrf.trim() },
    );
  }

  // Now navigate to the closed instance and capture what the student sees.
  await page.goto(instanceUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);
  await shot(page, `${VARIANT}-closed-instance`, { fullPage: true });
});
