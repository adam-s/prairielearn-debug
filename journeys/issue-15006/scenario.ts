import { test, expect, type Page } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';
const QID = 'zzDrawingGridZeroTol';
test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course/1/course_admin/questions');
  expect(r.rendered, `broken: ${r.reason}`).toBe(true);
  await page.getByLabel('Search by QID, title...').fill(QID);
  await page.getByRole('link', { name: new RegExp(QID) }).first().click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => {
    const cs = Array.from(document.querySelectorAll('canvas')) as HTMLCanvasElement[];
    return cs.some((c) => { try { return c.width > 40 && c.toDataURL().length > 5000; } catch { return false; } });
  }, { timeout: 30000 });
  await page.waitForTimeout(1200);
  const card = page.locator('div.card', { has: page.getByText(/expected tolerance/) }).first();
  const dir = process.env.PL_ARTIFACTS_DIR ?? '/tmp';
  await card.screenshot({ path: `${dir}/hint.png` });
});
