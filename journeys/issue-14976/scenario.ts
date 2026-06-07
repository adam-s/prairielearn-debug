import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// #14976 — a completed Getting Started checklist should auto-dismiss. Opening it on a
// finished course should redirect away (checklist gone, SideNav tab gone), not render
// the checklist again.
test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course/1/course_admin/getting_started');
  expect(r.rendered, `page broken: ${r.reason}`).toBe(true);
  await shot(page, 'landing', { fullPage: true });
  console.log('[14976] landed URL:', page.url());
  // After the fix: auto-dismissed -> redirected to instances + success flash; the
  // "Getting Started" SideNav tab is gone. Before the fix: still on the checklist.
  await expect(
    page.getByText(/completed the getting started checklist/i),
    'expected the auto-dismiss flash',
  ).toBeVisible();
  expect(page.url(), 'expected redirect away from the checklist').toContain('/course_admin/instances');
  await expect(page.getByRole('link', { name: 'Getting Started' })).toHaveCount(0);
});
