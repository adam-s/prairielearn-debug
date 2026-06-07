import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

/**
 * issue-2590: the help text under a DEFAULT pl-checkbox reads
 * "Select all possible options that apply." but parse() requires >= 1 option.
 *
 * Drives exampleCourse question element/checkbox, whose Part 1 (group_ans_original)
 * is a default <pl-checkbox> (no min/max-select, no detailed-help-text). We:
 *   1. screenshot the rendered help text (BEFORE: bare "all that apply"; AFTER: states min-1),
 *   2. prove the contradiction by submitting EMPTY and capturing the format error
 *      "You must select at least one option.".
 *
 * The id of element/checkbox is resolved from the questions-table JSON (stable per
 * golden reset) so the preview URL needs no hand-maintained id.
 */
async function resolveQuestionId(page: import('@playwright/test').Page, qid: string): Promise<number> {
  const resp = await page.request.get('/pl/course/1/course_admin/questions');
  const html = await resp.text();
  // The table data is embedded as JSON: ...{"id":106,...,"qid":"element/checkbox",...}
  // Find the object boundary that contains this qid and read its "id".
  const idx = html.indexOf(`"qid":"${qid}"`);
  expect(idx, `qid ${qid} not found in questions page`).toBeGreaterThan(-1);
  // The object starts with `{"id":"106",...,"qid":"element/checkbox",...}`. id is a
  // STRING. Take the last "id":"N" occurring before this qid (i.e. its own object).
  const before = html.slice(Math.max(0, idx - 600), idx);
  const matches = [...before.matchAll(/"id":"(\d+)"/g)];
  expect(matches.length, `could not parse id near qid ${qid}`).toBeGreaterThan(0);
  return Number(matches[matches.length - 1][1]);
}

test('pl-checkbox help text vs min-1 rule', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const qId = await resolveQuestionId(page, 'element/checkbox');

  const r = await gotoRendered(page, `/pl/course/1/question/${qId}/preview`);
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);

  // Part 1 (group_ans_original) help text. Server-rendered, so it's in the DOM.
  await shot(page, 'checkbox-preview', { fullPage: true });

  const allHelp = await page
    .locator('small.form-text.text-muted')
    .allInnerTexts()
    .catch(() => [] as string[]);
  console.log('HELP_TEXTS=' + JSON.stringify(allHelp));

  // Close-up of the default-checkbox help line for the before/after evidence.
  const part1 = page
    .locator('small.form-text.text-muted')
    .filter({ hasText: /all (possible )?options that apply|at least one option/i })
    .first();
  if ((await part1.count()) > 0) {
    await part1.scrollIntoViewIfNeeded();
    await shot(page, 'helptext-closeup');
  }

  // Prove the contradiction: submit EMPTY → "You must select at least one option."
  // Find the grade/save button on the preview and click without checking anything.
  const gradeBtn = page
    .getByRole('button', { name: /save (&|and) grade|grade|submit/i })
    .first();
  if ((await gradeBtn.count()) > 0) {
    await gradeBtn.click().catch(() => {});
    await page.waitForTimeout(1200);
    await shot(page, 'empty-submission-error', { fullPage: true });
    const bodyText = await page.evaluate(() => document.body?.innerText ?? '');
    console.log(
      'EMPTY_SUBMIT_ENFORCES_MIN1=' +
        /at least one option|must select at least/i.test(bodyText),
    );
  }

  // Desired post-fix behavior: the DEFAULT checkbox help text must NOT be the bare
  // "all that apply." with no minimum hint. BEFORE fix: FAILS. AFTER fix: PASSES.
  const bare = allHelp.some(
    (t) => /options that apply\.?$/i.test(t.trim()) && !/at least|one option/i.test(t),
  );
  expect(
    bare,
    `found bare 'all that apply' help text with no min hint: ${JSON.stringify(allHelp)}`,
  ).toBe(false);
});
