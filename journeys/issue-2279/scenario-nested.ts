import { test, expect } from '@playwright/test';
import { setPersona, shot, resetSteps } from '@pldebug/dev-tools/journey';

// A genuinely-unknown pl-* nested inside a passthrough parent (pl-question-panel)
// is re-traversed at render and must still be flagged.
test('nested-bogus-still-errors', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor', { baseUrl: 'http://127.0.0.1:3011' });
  await page.goto('http://127.0.0.1:3011/pl/course/1/question/213/preview', {
    waitUntil: 'domcontentloaded',
  });
  await shot(page, 'nested-bogus');
  await expect(
    page.getByText(/Unknown element: pl-bogus-nested-element/i).first(),
  ).toBeVisible();
});
