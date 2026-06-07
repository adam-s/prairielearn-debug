import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Reproduce issue 9806: pl-file-editor submission panel is blank.
// Flow (as student): open the testCourse homework "File editor submission panel
// (issue 9806)", open the question, click Save (the editor is pre-seeded with template
// content, so Save submits a non-empty file — no flaky typing needed), then look at the
// "Submitted answer" panel. BEFORE the fix its body is blank; AFTER it shows the saved
// file (name + collapsible preview).
//
// Render-gate every page; wait for the editor card to render before Save; never use
// networkidle (PL holds a socket open).

const VARIANT = process.env.PL_VARIANT ?? 'before';

test('pl-file-editor submission panel', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'student');

  // testCourse (QA 101) is course instance 2; the issue-9806 assessment lives there.
  const r = await gotoRendered(page, '/pl/course_instance/2/assessments');
  expect(r.rendered, `assessments page broken: ${r.reason} (http ${r.status})`).toBe(true);

  const assessmentLink = page.getByRole('link', { name: /File editor submission panel/i });
  await assessmentLink.first().waitFor({ state: 'visible', timeout: 30_000 });
  await assessmentLink.first().click();
  await page.waitForLoadState('domcontentloaded');

  // Homework: the question is reachable from the assessment instance.
  const questionLink = page.getByRole('link', { name: /File editor without submission preview/i });
  await questionLink.first().waitFor({ state: 'visible', timeout: 30_000 });
  await questionLink.first().click();
  await page.waitForLoadState('domcontentloaded');

  // Wait for the file-editor card to render (server-rendered markup, present immediately).
  await page.locator('[id^="file-editor-"]').first().waitFor({ state: 'visible', timeout: 30_000 });
  await shot(page, 'question-page'); // 01

  // Save the pre-seeded editor content (retry-safe).
  const saveBtn = page.getByRole('button', { name: /^Save$/ });
  await saveBtn.first().waitFor({ state: 'visible', timeout: 30_000 });
  await saveBtn.first().click();

  // Wait for the submission ("Submitted answer") panel to appear.
  await page
    .locator('[data-testid="submission-block"]')
    .first()
    .waitFor({ state: 'visible', timeout: 30_000 });
  await shot(page, `submission-panel-${VARIANT}`, { fullPage: true }); // 02

  if (VARIANT === 'after') {
    // AFTER the fix: the submission panel shows the saved file (name + preview list).
    const block = page.locator('[data-testid="submission-block"]').first();
    await expect(block.getByText('answer.py', { exact: false }).first()).toBeVisible();
  }
});
