import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-14506 — Rubric settings: Positive/Negative grading radios must be HIDDEN
// when the selected mode's max points are 0 (auto-only question + "apply to manual points").
//
// This harness scenario drove the canonical before/after evidence (screenshots/,
// screenshots-after/, screenshots-redteam/). The CI-idiom REGRESSION TEST (red on
// base, green with fix) lives in the worktree:
//   apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts
// ("starting-points radios hide when rubric applies to manual points (max_manual_points = 0)").
// NOTE: RubricSettings is a hydrated component; clicks before hydration are lost, so
// the e2e test retries each mode switch until its reactive effect appears.
//
// Flow: student submits+grades the auto-only MC question -> instructor opens that
// instance question in manual grading -> expand Rubric settings -> select "Apply rubric
// to manual points (out of 0...)" -> the Positive/Negative grading radio group must
// disappear (base: still visible = BUG; after fix: hidden).

const AFTER_FIX = process.env.PL_VARIANT_AFTER_FIX === '1';

test('reproduce: starting-points radios on auto-only manual grading', async ({ page, context }) => {
  resetSteps();

  // ---- 1. Student: open the assessment, answer, Save & Grade ----
  await setPersona(page, context, 'student');
  let r = await gotoRendered(page, '/pl/course_instance/1/assessments');
  expect(r.rendered, `assessments page broken: ${r.reason}`).toBe(true);
  await page.getByRole('link', { name: /Manual grading zero-points repro/i }).first().click();
  await page.waitForLoadState('domcontentloaded');
  // Into the single question (homework auto-creates the instance).
  const qLink = page.getByRole('link', { name: /Template pl-multiple-choice/i });
  if (await qLink.count()) {
    await qLink.first().click();
    await page.waitForLoadState('domcontentloaded');
  }
  // Select the correct answer (Springfield) then Save & Grade (exact button text).
  const springfield = page.getByText('Springfield', { exact: false });
  if (await springfield.count()) await springfield.first().click();
  const gradeBtn = page.getByRole('button', { name: 'Save & Grade' });
  await expect(gradeBtn.first()).toBeVisible({ timeout: 10000 });
  await gradeBtn.first().click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1000);
  await shot(page, 'student-graded');

  // ---- 2. Instructor: go to the assessment's manual grading ----
  await setPersona(page, context, 'instructor');
  r = await gotoRendered(page, '/pl/course_instance/1/instructor/instance_admin/assessments');
  expect(r.rendered, `instructor assessments broken: ${r.reason}`).toBe(true);

  // Discover the assessment id from the row link, then build manual_grading URLs.
  const assessmentHref = await page
    .getByRole('row', { name: /Manual grading zero-points repro/i })
    .getByRole('link')
    .first()
    .getAttribute('href');
  const m = assessmentHref?.match(/assessment\/(\d+)/);
  expect(m, `could not find assessment id in href ${assessmentHref}`).toBeTruthy();
  const aid = m![1];

  r = await gotoRendered(page, `/pl/course_instance/1/instructor/assessment/${aid}/manual_grading`);
  expect(r.rendered, `manual grading page broken: ${r.reason}`).toBe(true);
  await shot(page, 'manual-grading-overview');

  // Go to the assessment-question manual grading page (lists instance questions).
  const aqHref = await page
    .getByRole('link', { name: /Template pl-multiple-choice|Question 1/i })
    .first()
    .getAttribute('href');
  expect(aqHref, 'could not find assessment-question link').toBeTruthy();
  r = await gotoRendered(page, aqHref!);
  expect(r.rendered, `assessment-question page broken: ${r.reason}`).toBe(true);
  await shot(page, 'assessment-question-page');

  // Open a specific instance question (the grading view that hosts Rubric settings).
  const iqHref = await page
    .locator('a[href*="/manual_grading/instance_question/"]')
    .first()
    .getAttribute('href');
  if (iqHref) {
    r = await gotoRendered(page, iqHref);
    expect(r.rendered, `instance-question page broken: ${r.reason}`).toBe(true);
  }
  await page.waitForTimeout(500);
  await shot(page, 'instance-question-page');

  // ---- 3. Expand Rubric settings ----
  const toggle = page.getByRole('button', { name: /Toggle rubric settings/i });
  await expect(toggle.first()).toBeVisible({ timeout: 10000 });
  await toggle.first().click();
  await page.waitForTimeout(600);
  await shot(page, 'rubric-settings-expanded');

  // ---- 4. Select "Apply rubric to manual points (out of 0 ...)" ----
  // The two mode radios only render when max_auto_points > 0 (true here).
  const applyManualRadio = page
    .locator('label:has-text("Apply rubric to manual points")')
    .locator('input[type="radio"]');
  if (await applyManualRadio.count()) {
    await applyManualRadio.first().check();
    await page.waitForTimeout(400);
  }
  await shot(page, 'after-select-apply-manual');

  // ---- 5. Inspect the Positive/Negative grading radio group ----
  const positiveLabel = page.getByText(/Positive grading \(start at zero/i);
  const negativeLabel = page.getByText(/Negative grading/i);
  const posVisible = (await positiveLabel.count()) ? await positiveLabel.first().isVisible() : false;
  const negVisible = (await negativeLabel.count()) ? await negativeLabel.first().isVisible() : false;
  // eslint-disable-next-line no-console
  console.log(`[14506] AFTER_FIX=${AFTER_FIX} positiveVisible=${posVisible} negativeVisible=${negVisible}`);
  await shot(page, 'starting-points-radios');

  if (AFTER_FIX) {
    expect(posVisible, 'positive radio should be HIDDEN when max points = 0').toBe(false);
    expect(negVisible, 'negative radio should be HIDDEN when max points = 0').toBe(false);
  } else {
    // Document the bug: on base, the radios remain visible despite max points = 0.
    expect(posVisible || negVisible, 'BUG: starting-points radios still visible at max points = 0').toBe(true);
  }
});
