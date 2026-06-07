import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Red-team for issue-14506: the starting-points radios must HIDE only when the
// selected mode's base max points are 0, and must SHOW for every nonzero case.
// Same auto-only question (max_auto_points=5, max_manual_points=0): toggling the
// mode flips the relevant max between 0 (manual) and 5 (total).

test('red-team: radios hide at max=0, show at max>0 (mode toggle)', async ({ page, context }) => {
  resetSteps();

  // Student submit+grade.
  await setPersona(page, context, 'student');
  let r = await gotoRendered(page, '/pl/course_instance/1/assessments');
  expect(r.rendered).toBe(true);
  await page.getByRole('link', { name: /Manual grading zero-points repro/i }).first().click();
  await page.waitForLoadState('domcontentloaded');
  const qLink = page.getByRole('link', { name: /Template pl-multiple-choice/i });
  if (await qLink.count()) {
    await qLink.first().click();
    await page.waitForLoadState('domcontentloaded');
  }
  const springfield = page.getByText('Springfield', { exact: false });
  if (await springfield.count()) await springfield.first().click();
  const gradeBtn = page.getByRole('button', { name: 'Save & Grade' });
  await expect(gradeBtn.first()).toBeVisible({ timeout: 10000 });
  await gradeBtn.first().click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(800);

  // Instructor -> manual grading -> instance question.
  await setPersona(page, context, 'instructor');
  r = await gotoRendered(page, '/pl/course_instance/1/instructor/instance_admin/assessments');
  expect(r.rendered).toBe(true);
  const assessmentHref = await page
    .getByRole('row', { name: /Manual grading zero-points repro/i })
    .getByRole('link')
    .first()
    .getAttribute('href');
  const aid = assessmentHref!.match(/assessment\/(\d+)/)![1];
  r = await gotoRendered(page, `/pl/course_instance/1/instructor/assessment/${aid}/manual_grading`);
  expect(r.rendered).toBe(true);
  const aqHref = await page
    .getByRole('link', { name: /Template pl-multiple-choice|Question 1/i })
    .first()
    .getAttribute('href');
  r = await gotoRendered(page, aqHref!);
  expect(r.rendered).toBe(true);
  const iqHref = await page
    .locator('a[href*="/manual_grading/instance_question/"]')
    .first()
    .getAttribute('href');
  if (iqHref) {
    r = await gotoRendered(page, iqHref);
    expect(r.rendered).toBe(true);
  }
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: /Toggle rubric settings/i }).first().click();
  await page.waitForTimeout(600);

  const positiveLabel = page.getByText(/Positive grading \(start at zero/i);
  const isPosVisible = async () =>
    (await positiveLabel.count()) ? await positiveLabel.first().isVisible() : false;

  // Mode 1: apply to MANUAL points (max_manual_points = 0) -> radios HIDDEN.
  await page
    .locator('label:has-text("Apply rubric to manual points")')
    .locator('input[type="radio"]')
    .first()
    .check();
  await page.waitForTimeout(400);
  const hiddenAtZero = await isPosVisible();
  await shot(page, 'mode-manual-max0');
  // eslint-disable-next-line no-console
  console.log(`[14506-rt] manual mode (max=0): positiveVisible=${hiddenAtZero}`);

  // Mode 2: apply to TOTAL points (max_points = 5) -> radios SHOWN.
  await page
    .locator('label:has-text("Apply rubric to total points")')
    .locator('input[type="radio"]')
    .first()
    .check();
  await page.waitForTimeout(400);
  const shownAtFive = await isPosVisible();
  await shot(page, 'mode-total-max5');
  // eslint-disable-next-line no-console
  console.log(`[14506-rt] total mode (max=5): positiveVisible=${shownAtFive}`);

  expect(hiddenAtZero, 'radios must be HIDDEN when selected mode max = 0').toBe(false);
  expect(shownAtFive, 'radios must be SHOWN when selected mode max > 0').toBe(true);
});
