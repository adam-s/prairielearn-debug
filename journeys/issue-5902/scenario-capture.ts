import { test } from '@playwright/test';
import { setPersona, gotoRendered, resetSteps } from '@pldebug/dev-tools/journey';
import { writeFileSync } from 'node:fs';

// Capture per-card screenshots of the question panel after an empty submission, so
// the before/after evidence shows each element's input region clearly. VARIANT label
// comes from PL_VARIANT_LABEL (before-fix | after-fix). Output dir = PL_ARTIFACTS_DIR.

const PREVIEW_URL = '/pl/course/1/question/121/preview';
const LABEL = process.env.PL_VARIANT_LABEL ?? 'state';
const DIR = process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/issue-5902/screenshots';

async function cardShot(page: any, header: string, file: string) {
  // Select the inner pl-card whose OWN header has the text (xpath parent of the
  // header), not the outer question-panel wrapper card.
  const card = page.locator(`xpath=//div[contains(@class,"card-header") and contains(normalize-space(.),"${header}")]/parent::div[contains(@class,"card")]`).first();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const buf = await card.screenshot({ type: 'jpeg', quality: 70 });
  writeFileSync(file, buf);
}

test('capture', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, PREVIEW_URL);
  if (!r.rendered) throw new Error('preview broken: ' + r.reason);
  await page.locator('form.question-form').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(1000);

  const submit = page.locator('button.question-grade, button.question-save').first();
  await submit.waitFor({ state: 'visible', timeout: 15000 });
  await submit.click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(1500);

  await cardShot(page, 'pl-file-upload', `${DIR}/card-file-upload-${LABEL}.jpg`);
  await cardShot(page, 'pl-file-editor', `${DIR}/card-file-editor-${LABEL}.jpg`);
  await cardShot(page, 'pl-rich-text-editor', `${DIR}/card-rich-text-${LABEL}.jpg`);

  const badgeInfo = await page.evaluate(() => {
    const form = document.querySelector('form.question-form');
    const scope = (header: string) => {
      const cards = Array.from((form ?? document).querySelectorAll('.card'));
      const card = cards.find((c) => c.querySelector('.card-header')?.textContent?.includes(header));
      if (!card) return { found: false, hasBadge: false };
      const hasBadge = !!Array.from(card.querySelectorAll('.badge')).find((b) => /Invalid/.test(b.textContent || ''));
      return { found: true, hasBadge };
    };
    return { fileUpload: scope('pl-file-upload'), fileEditor: scope('pl-file-editor'), richText: scope('pl-rich-text-editor') };
  });
  console.log('BADGE_INFO=' + JSON.stringify(badgeInfo));
});
