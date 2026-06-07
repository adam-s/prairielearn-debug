import { writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-14858: pl-image-capture must show an "Invalid" badge when a required
// image (allow-blank="false") is left blank. The exampleCourse demo question
// `element/imageCapture` (question id 119) has:
//   - solution-1.jpg  (required)
//   - solution-2.jpg  (required, mobile disabled)
//   - solution-3.jpg  (allow-blank="true" → optional; must NOT show the badge)
// We submit with no images and capture the resulting submission render.
//
// Run directly against the warm, course-synced app (no db-reset) per
// "run playwright outside the container if all you need is a headless browser".
// SHOT_PREFIX labels the run: `base` (fix stashed) vs `fix` (fix applied).

const PREFIX = process.env.SHOT_PREFIX ?? 'run';
const ART = process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/issue-14858/screenshots';
const PREVIEW = '/pl/course_instance/1/instructor/question/119/preview';

test('image-capture invalid badge', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const r = await gotoRendered(page, PREVIEW);
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);

  // The three image-capture cards must be present before we judge anything.
  await page.locator('.image-capture-card').first().waitFor({ state: 'visible' });
  const nCards = await page.locator('.image-capture-card').count();
  expect(nCards, 'expected 3 image-capture cards').toBe(3);

  await shot(page, `${PREFIX}-clean`, { fullPage: true });
  await page
    .locator('.image-capture-card')
    .first()
    .screenshot({ path: `${ART}/${PREFIX}-card-clean.png` });

  // Submit with NO image captured → parse() records a format error for the two
  // required captures. Manual grading → the button is "Save".
  const saveExact = page.getByRole('button', { name: /^Save$/ });
  if (await saveExact.first().isVisible().catch(() => false)) {
    await saveExact.first().click();
  } else {
    await page.getByRole('button', { name: /Save/ }).first().click();
  }

  // Re-render after submission. Socket keeps networkidle from firing; settle DOM.
  await page.waitForLoadState('domcontentloaded');
  await page.locator('.image-capture-card').first().waitFor({ state: 'visible' });
  await page.waitForTimeout(600);

  await shot(page, `${PREFIX}-submitted`, { fullPage: true });
  await page
    .locator('.image-capture-card')
    .first()
    .screenshot({ path: `${ART}/${PREFIX}-card-submitted.png` });

  // Empirical evidence for the timeline: how many "Invalid" badges rendered, and
  // whether the optional (allow-blank) card stayed clean.
  const badgeCount = await page
    .locator('.image-capture-card .badge', { hasText: 'Invalid' })
    .count();
  const borderCount = await page.locator('.image-capture-card.border-danger').count();
  const summary = { prefix: PREFIX, cards: nCards, invalidBadges: badgeCount, redBorders: borderCount };
  writeFileSync(`${ART}/${PREFIX}-summary.json`, JSON.stringify(summary, null, 2));
  console.log('IMAGE_CAPTURE_SUMMARY', JSON.stringify(summary));
});
