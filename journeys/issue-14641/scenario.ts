import { writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-14641: rubric editor textareas (Detailed explanation / Grader note) don't
// auto-resize. Add a rubric item, fill a long multi-line explanation, and MEASURE
// the textarea: before = fixed height (clientHeight << scrollHeight, truncated);
// after = grows to fit (clientHeight ≈ scrollHeight). SHOT_PREFIX labels base/fix.

const PREFIX = process.env.SHOT_PREFIX ?? 'run';
const ART = process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/issue-14641/screenshots';
const RUBRIC = process.env.RUBRIC_URL ?? '/pl/course_instance/1/instructor/assessment/7/manual_grading/assessment_question/95';
const LONG =
  'Award full credit if the solution is correct AND well explained.\n' +
  'Line 2: the derivation must show each algebra step.\n' +
  'Line 3: units are required on the final answer.\n' +
  'Line 4: partial credit for a correct method with an arithmetic slip.\n' +
  'Line 5: no credit if the approach is fundamentally wrong.\n' +
  'Line 6: see the rubric guidelines for edge cases and examples.';

test('rubric textarea autoresize', async ({ page, context }) => {
  test.setTimeout(320000);
  page.setDefaultNavigationTimeout(260000); // first render may wait on a slow Python worker spawn under host load
  await page.setViewportSize({ width: 1300, height: 1150 }); // tall enough to show the whole rubric form
  resetSteps();
  await setPersona(page, context, 'admin');

  const r = await gotoRendered(page, RUBRIC);
  expect(r.rendered, `rubric page broken: ${r.reason} (http ${r.status})`).toBe(true);

  // The rubric editor is collapsed behind a "Toggle rubric settings" button.
  const toggle = page.getByRole('button', { name: /Toggle rubric settings/i }).first();
  if (await toggle.isVisible().catch(() => false)) {
    await toggle.click();
    await page.waitForTimeout(500);
  }
  // Enable rubric grading if a "Use rubric" control is present.
  const useRubric = page.getByLabel(/use rubric/i).first();
  if (await useRubric.isVisible().catch(() => false)) {
    await useRubric.check().catch(() => {});
    await page.waitForTimeout(300);
  }
  await page.locator('#rubric-editor').first().waitFor({ state: 'visible' });

  // Add a rubric item so the per-item textareas appear.
  await page.getByRole('button', { name: 'Add item' }).first().click();
  const explanation = page.locator('textarea[aria-label="Explanation"]').first();
  await explanation.waitFor({ state: 'visible' });

  // Fill a long, multi-line explanation.
  await explanation.fill(LONG);
  await page.waitForTimeout(500);

  const m = await explanation.evaluate((el: HTMLTextAreaElement) => ({
    clientHeight: Math.round(el.clientHeight),
    scrollHeight: Math.round(el.scrollHeight),
    overflowY: getComputedStyle(el).overflowY,
    cappedAt300: el.clientHeight <= 302,
    scrolls: el.scrollHeight > el.clientHeight + 2,
  }));
  const summary = { prefix: PREFIX, explanation: m };
  writeFileSync(`${ART}/${PREFIX}-measure.json`, JSON.stringify(summary, null, 2));
  console.log('RUBRIC_MEASURE', JSON.stringify(summary));

  // Capture the COMPLETE rubric editor form (header → row with capped textarea →
  // Add item / Save), so the screenshot shows a correctly-rendered, whole form.
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const ed = document.querySelector('#rubric-editor');
    ed?.scrollIntoView({ block: 'start' });
  });
  await page.waitForTimeout(300);
  // Scroll the rubric settings header to the top, then capture the viewport — with
  // the textarea capped at 300px the whole form (header → row → Add item/Save) fits.
  await page.evaluate(() => {
    const hdr = document.querySelector('#rubric-editor');
    hdr?.scrollIntoView({ block: 'start' });
    window.scrollBy(0, -16);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${ART}/${PREFIX}-rubric-form.png` });
});
