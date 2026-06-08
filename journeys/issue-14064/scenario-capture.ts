// Capture the "Instructor message:" headline for a question whose generate()
// raises a MULTI-LINE exception. Run twice — once with the buggy code (BEFORE)
// and once with the fix (AFTER) — to produce the comparison screenshots.
//
// PL_SHOT_SUBDIR controls the output subdir (before|after).
import { expect, test } from '@playwright/test';
import { gotoRendered, resetSteps, setPersona, shot } from '@pldebug/dev-tools/journey';

const SUBDIR = process.env.PL_SHOT_SUBDIR ?? 'after';
const Q_ID = process.env.PL_Q_ID ?? '211';

test('multi-line exception instructor message', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  // Open the temp broken question's preview directly. Generating the variant
  // raises a multi-line exception → PL records a course issue and renders it
  // inline with the "Instructor message:" row. A second load ensures the issue
  // (created on the first generate) is present.
  await gotoRendered(page, `/pl/course_instance/1/instructor/question/${Q_ID}/preview`);
  await page.waitForTimeout(800);
  const prev = await gotoRendered(
    page,
    `/pl/course_instance/1/instructor/question/${Q_ID}/preview`,
  );
  expect(prev.rendered, `preview broken: ${prev.reason} (http ${prev.status})`).toBe(true);
  await page.waitForTimeout(1200);

  // Render-gate on the issue card's "Instructor message:" row before capturing.
  const label = page.getByText('Instructor message:', { exact: false }).first();
  await expect(label, 'issue card with "Instructor message:" did not render').toBeVisible({
    timeout: 15000,
  });

  // Screenshot the issue card (label + headline + console-log panel) so the
  // before/after difference in the headline is visible in context.
  const card = page.locator('.card', { hasText: 'Instructor message:' }).first();
  await expect(card).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  const box = await card.boundingBox();
  const file = await shot(page, `${SUBDIR}-instructor-message`, { fullPage: false });
  if (box) {
    await page.screenshot({
      path: file.replace('.jpg', '-card.png'),
      clip: {
        x: Math.max(0, box.x - 4),
        y: Math.max(0, box.y - 4),
        width: Math.min(box.width + 8, 1100),
        height: Math.min(box.height + 8, 760),
      },
    });
  }

  // Log the rendered headline so the comparison is also machine-checkable.
  const headline = await card
    .getByRole('row')
    .filter({ hasText: 'Instructor message:' })
    .locator('td')
    .innerText()
    .catch(() => '(n/a)');
  // eslint-disable-next-line no-console
  console.log(`[${SUBDIR}] instructor_message headline === ${JSON.stringify(headline)}`);
});
