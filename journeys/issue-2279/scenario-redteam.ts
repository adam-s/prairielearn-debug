import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Red-team: legitimate elements must render with NO Issue / error after the fix.
// Covers: valid core pl-*, a pl-*-prefixed COURSE element, a non-pl- course
// element, plain HTML, and pl-checkbox with inner pl-answer children.
const PREVIEW_URL = '/pl/course/1/question/154/preview';

test('redteam-legit-elements-render-clean', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const prev = await gotoRendered(page, PREVIEW_URL);
  expect(prev.rendered, `preview broken: ${prev.reason} (http ${prev.status})`).toBe(true);

  await shot(page, 'redteam-preview');

  // No Issue panel and no "Unknown element" error must appear.
  await expect(
    page.getByText(/Unknown element/i),
    'legit elements were wrongly flagged as unknown',
  ).toHaveCount(0);
  await expect(
    page.getByText('Error creating question variant'),
    'legit elements caused a variant error',
  ).toHaveCount(0);
  // The pl-redteam course element should have rendered its content.
  await expect(page.getByText('pl-redteam course element rendered OK')).toBeVisible();
});
