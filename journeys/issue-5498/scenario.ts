import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue 5498: when grade() throws a fatal error, the variant must be marked
// broken so the student can move on (a "Try again" / new variant flow). Before
// the fix the student is stuck re-grading the same broken variant; after the fix
// the question shows "Try again" and a fresh variant is generated.
//
// Drives testCourse `brokenGrading` (grade() raises) in Homework
// `hw1-automaticTestSuite` (assessment 44, course_instance 2), as a student.

const ASSESSMENT_URL = '/pl/course_instance/2/assessment/44';

test('broken grading variant flow', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'student');

  // Open the assessment (creates the assessment instance, redirects to it).
  let r = await gotoRendered(page, ASSESSMENT_URL);
  expect(r.rendered, `assessment broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'assessment');

  // Open the broken grading question.
  const qLink = page.getByRole('link', { name: /Broken grading function/i }).first();
  await qLink.waitFor({ state: 'visible', timeout: 15000 });
  await qLink.click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(700);
  await shot(page, 'question-before-grade');

  // Enter the answer (integer input, answers-name="x"; the hint says it's 3).
  const input = page.locator('input[name="x"]');
  await input.waitFor({ state: 'visible', timeout: 15000 });
  await input.fill('3');

  // Click Grade.
  const gradeBtn = page.getByRole('button', { name: /Grade/i }).first();
  await gradeBtn.click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(2000);

  // Scroll the question card into view so the action buttons + variant status are
  // visible in the screenshot (the error issue panel otherwise fills the fold).
  const card = page.locator('.question-container, .card').filter({ hasText: /Broken grading|x=|Try again|Grade/i }).first();
  await card.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(300);
  await shot(page, 'after-grade-question-card');
  await shot(page, 'after-grade-fullpage', { fullPage: true });

  // "Try again" navigates to the instance-question URL (tryAgainUrl === iqUrl),
  // which regenerates a variant (the broken one is skipped). Capture whether the
  // student gets a fresh, gradable question.
  const tryAgainCount0 = await page.getByRole('button', { name: /Try again/i }).count();
  const iqUrl = page.url().split('?')[0];
  await page.goto(iqUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  await shot(page, 'after-try-again');
  // eslint-disable-next-line no-console
  console.log(`[5498] tryAgainButtonsBeforeReload=${tryAgainCount0} reloadedUrl=${iqUrl}`);

  // After the fix the broken variant is skipped and a FRESH, gradable variant is
  // shown (answer input + Grade button, no error issue). Before the fix the same
  // broken variant is reused, so the error issue persists and no clean input.
  const freshInputVisible = await page.locator('input[name="x"]').first().isVisible().catch(() => false);
  // A fresh gradable variant shows the Grade button; the broken-variant state
  // hides it (question-render: showGradeButton=false when broken_at is set).
  const gradeButtonVisible = (await page.getByRole('button', { name: /Grade/i }).count()) > 0;
  // The red "Issue" error panel from the broken grade is gone on the fresh variant.
  const errorPanelVisible = (await page.locator('.card-header:has-text("Issue"), .alert:has-text("Error grading")').count()) > 0;
  // eslint-disable-next-line no-console
  console.log(`[5498] freshInputVisible=${freshInputVisible} gradeButtonVisible=${gradeButtonVisible} errorPanelVisible=${errorPanelVisible}`);

  // The student can progress: a fresh, gradable variant (input + Grade) is shown
  // and the broken-grade error panel is gone.
  expect(freshInputVisible, 'expected a fresh gradable variant input after Try again').toBe(true);
  expect(gradeButtonVisible, 'expected the Grade button on the fresh variant').toBe(true);
  expect(errorPanelVisible, 'expected the broken-grading Issue panel to be gone').toBe(false);
});
