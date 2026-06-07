import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #3120: re-submitting an identical wrong answer should carry no penalty.
// We drive an Exam as a student, grade a wrong answer to partialCredit3
// (autoPoints [13,13,8,0.5,0.1]), then grade the SAME wrong answer again, and
// screenshot the submission panel after each grade. With the fix, the second
// (identical) submission renders "invalid, not gradable" and does not consume an
// attempt; before the fix it counted as a second wrong attempt.

const BASE = process.env.PL_BASE_URL ?? 'http://127.0.0.1:3012';

test('re-grading an identical wrong answer', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'student', { baseUrl: BASE });

  // Find and start the automatic-test-suite exam.
  let r = await gotoRendered(page, '/pl/course_instance/1/assessments', { baseUrl: BASE });
  expect(r.rendered, `assessments page broken: ${r.reason}`).toBe(true);

  const examLink = page.locator('a', { hasText: 'exam1-automaticTestSuite' }).first();
  const examHref = (await examLink.count())
    ? await examLink.getAttribute('href')
    : await page.locator('td a').filter({ hasText: /exam/i }).first().getAttribute('href');
  expect(examHref, 'could not find an exam link').toBeTruthy();
  r = await gotoRendered(page, examHref!, { baseUrl: BASE });
  expect(r.rendered).toBe(true);

  // Start the assessment if not already started. Exams gate the start button
  // behind an honor-code checkbox.
  const startBtn = page.locator('#start-assessment, button:has-text("Start assessment")');
  if (await startBtn.count()) {
    const honor = page.locator('input[type="checkbox"]#certify-pledge, input[type="checkbox"]');
    if (await honor.count()) {
      await honor.first().check().catch(() => {});
    }
    await startBtn.first().click();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(500);
  }

  // Navigate to the first question (a multi-attempt auto-graded question).
  const q1 = page.locator('a:has-text("Question 1"), a:has-text("Question")').first();
  if (await q1.count()) {
    await q1.click();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(500);
  }
  await shot(page, 'question-before-submission');

  async function gradeWrong(label: string) {
    // Fill the question's answer input with a clearly-wrong value.
    const input = page.locator('.question-form input[type="text"], .question-form input[type="number"]').first();
    await input.fill('-9999');
    const grade = page.locator('button[name="__action"][value="grade"]');
    await grade.first().click();
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(1000);
    await shot(page, label);
  }

  await gradeWrong('first-wrong-grade');
  await gradeWrong('second-identical-wrong-grade');

  // After the fix, the latest submission should show "invalid, not gradable".
  await expect(page.locator('text=invalid, not gradable').first()).toBeVisible();
});
