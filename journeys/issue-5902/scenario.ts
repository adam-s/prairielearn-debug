import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-5902: an invalid/ungradable submission should show the "Invalid" indicator
// BESIDE each input, not only in the submitted-answer panel. pl-file-upload already
// does this; pl-file-editor and pl-rich-text-editor do not. We submit empty answers
// to the comparison question and screenshot the question panel: file-upload shows a
// red "Invalid" badge beside it; file-editor / rich-text show nothing (the defect).
// After the fix, all three show the badge.

// Course-level question preview for element/invalidIndicatorCompare (DB id 121).
const PREVIEW_URL = '/pl/course/1/question/121/preview';

test('reproduce', async ({ page, context }) => {
  resetSteps();

  await setPersona(page, context, 'instructor');

  const r = await gotoRendered(page, PREVIEW_URL);
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);
  // Wait for the question form + the three elements to hydrate.
  await page.locator('form.question-form').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1000);
  await shot(page, 'preview-empty', { fullPage: true }); // 01

  // Submit empty → triggers a format error in all three elements. The format
  // error is added during parse(), which runs on Save (this manual-graded question
  // shows "Save"; auto-graded questions would show "Save & Grade" — same parse path).
  const submit = page.locator('button.question-grade, button.question-save').first();
  await submit.waitFor({ state: 'visible', timeout: 15000 });
  await submit.click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1500);

  // BEFORE-FIX state: the question panel. file-upload shows the "Invalid" badge;
  // file-editor + rich-text do not.
  await shot(page, 'question-panel-after-submit', { fullPage: true }); // 02

  // Inspect each element's QUESTION-panel render (inside form.question-form) for the
  // "Invalid" badge beside the input. We scope to each authored card by its header.
  const badgeInfo = await page.evaluate(() => {
    const form = document.querySelector('form.question-form');
    const scope = (header: string) => {
      const cards = Array.from((form ?? document).querySelectorAll('.card'));
      const card = cards.find((c) => c.querySelector('.card-header')?.textContent?.includes(header));
      if (!card) return { found: false, hasBadge: false };
      const text = (card as HTMLElement).innerText || '';
      const hasBadge = !!Array.from(card.querySelectorAll('.badge')).find((b) =>
        /Invalid/.test(b.textContent || ''),
      );
      return { found: true, hasBadge, text: text.slice(0, 120) };
    };
    return {
      fileUpload: scope('pl-file-upload'),
      fileEditor: scope('pl-file-editor'),
      richText: scope('pl-rich-text-editor'),
    };
  });
  console.log('BADGE_INFO=' + JSON.stringify(badgeInfo));

  // Sanity: all three cards were found in the question panel.
  expect(badgeInfo.fileUpload.found && badgeInfo.fileEditor.found && badgeInfo.richText.found, 'all 3 cards present').toBe(true);

  // The sibling already shows the badge beside the input.
  expect(badgeInfo.fileUpload.hasBadge, 'pl-file-upload should show Invalid beside input').toBe(true);

  // The assertion that FAILS before the fix and PASSES after: the defect element
  // must also show the "Invalid" badge beside its input.
  expect(
    badgeInfo.fileEditor.hasBadge,
    'pl-file-editor should show Invalid beside input (defect before fix)',
  ).toBe(true);
});
