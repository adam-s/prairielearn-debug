import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Red-team the issue-10399 fix against sibling inputs. Assumes the rubric + grading
// are already seeded (run scenario.ts first in the same warm session, or reuse the
// graded instance question). Drives ONLY the student-side interactions.
//
// Siblings exercised:
//   (A) repeated collapse/expand — popover re-opens after expand, re-dismisses on collapse.
//   (B) cross-panel isolation — collapsing the *submitted-answer* panel must NOT close
//       the feedback panel's rubric popover (scoping correctness).

const BASE = process.env.PL_BASE_URL ?? 'http://127.0.0.1:3013';
const CI = '/pl/course_instance/1';
const ASSESSMENT_TITLE = 'Homework with autograded and manually graded questions';
const QUESTION_LINK = 'Demo: Markdown editing with live preview';
const EXPLANATION = 'This explanation should disappear with the panel when collapsed.';

test('red-team: repeated collapse + cross-panel isolation (issue-10399)', async ({
  page,
  context,
}) => {
  resetSteps();
  await setPersona(page, context, 'student', { baseUrl: BASE });

  let r = await gotoRendered(page, `${CI}/assessments`, { baseUrl: BASE });
  expect(r.rendered, `assessments broken: ${r.reason}`).toBe(true);
  await page.getByRole('link', { name: ASSESSMENT_TITLE }).first().click();
  await page.waitForLoadState('domcontentloaded');
  await page.getByRole('link', { name: QUESTION_LINK }).first().click();
  await page.waitForLoadState('domcontentloaded');

  const infoBtn = page.locator('[data-testid="rubric-item-explanation"]').first();
  await expect(infoBtn, 'rubric (i) present').toBeVisible({ timeout: 15000 });
  const popover = page.locator('.popover');

  const feedbackCollapse = page
    .locator('.grading-block .collapsible-card-header [data-bs-toggle="collapse"]')
    .first();
  const feedbackBody = page.locator('[id^="submission-feedback-"][id$="-body"]').first();

  const openPopover = async () => {
    await expect(async () => {
      await infoBtn.click();
      await expect(popover).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 12000 });
    await expect(popover).toContainText(EXPLANATION, { timeout: 5000 });
  };

  // (A) Two full cycles: open → collapse (popover gone) → expand → open again.
  for (let cycle = 1; cycle <= 2; cycle++) {
    await expect(feedbackBody, `cycle ${cycle}: panel expanded`).toBeVisible();
    await openPopover();
    await feedbackCollapse.click();
    await page.waitForTimeout(700);
    await expect(popover, `cycle ${cycle}: popover dismissed on collapse`).toHaveCount(0);
    // expand again for the next cycle / for part B
    await feedbackCollapse.click();
    await page.waitForTimeout(700);
    await expect(feedbackBody, `cycle ${cycle}: panel re-expanded`).toBeVisible();
  }
  await shot(page, 'redteam-after-cycles');

  // (B) Cross-panel isolation: open the feedback popover, then collapse the SUBMITTED
  // ANSWER panel. The feedback popover must remain open (different container).
  await openPopover();
  const submittedCollapse = page
    .locator('[data-testid="submission-block"] .collapsible-card-header [data-bs-toggle="collapse"]')
    .first();
  await expect(submittedCollapse, 'submitted-answer collapse present').toBeVisible();
  const submittedBody = page.locator('.js-submission-body').first();
  await expect(submittedBody, 'submitted body initially expanded').toBeVisible();
  await submittedCollapse.click();
  await page.waitForTimeout(700);
  await expect(submittedBody, 'submitted body collapsed').not.toBeVisible();
  // The feedback popover should be UNAFFECTED.
  await expect(popover, 'feedback popover unaffected by unrelated panel collapse').toBeVisible();
  await shot(page, 'redteam-cross-panel');
});
