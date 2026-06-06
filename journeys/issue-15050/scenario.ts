import { test, expect, type Page } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// #15050 — Tanstack table: a column filter stays active (here we filter the Topic
// column on the instructor Questions table) but the only on-screen sign is a muted
// "Showing X of Y" count plus an always-present, text-styled circled-x. We capture
// the unfiltered vs filtered toolbar to show they look near-identical (the bug),
// then assert an *evident* active-filter indicator exists — which fails before the
// fix and passes after.

const QUESTIONS_URL = '/pl/course/1/course_admin/questions';
const FILTER_TOPIC = 'Math'; // a real exampleCourse topic (12 of ~210) → clear reduction
const SEARCH_INPUT = 'input[aria-label^="Search by QID"]';

// Read the displayed/total counts from the toolbar's "Showing X of Y …" status
// text (present whenever no rows are selected) — robust even if a filter yields 0 rows.
async function readShowing(page: Page): Promise<{ shown: number; total: number }> {
  const txt = (await page.locator('text=/Showing\\s+\\d+\\s+of\\s+\\d+/').first().textContent()) ?? '';
  const m = txt.match(/Showing\s+(\d+)\s+of\s+(\d+)/);
  return { shown: m ? Number(m[1]) : -1, total: m ? Number(m[2]) : -1 };
}

// Element-level shot of the table card's toolbar row (search + column manager +
// filter indicator) — the region the issue is about. Saved beside the numbered
// shots so it can be uploaded as PR before/after evidence.
async function shotToolbar(page: Page, name: string) {
  const dir = process.env.PL_ARTIFACTS_DIR ?? '/tmp';
  const toolbar = page
    .locator(SEARCH_INPUT)
    .locator('xpath=ancestor::div[contains(@class,"card-body")][1]');
  try {
    await toolbar.screenshot({ path: `${dir}/${name}.png` });
  } catch {
    await page.screenshot({ path: `${dir}/${name}.png` });
  }
}

test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  // --- Unfiltered baseline ---
  let r = await gotoRendered(page, QUESTIONS_URL);
  expect(r.rendered, `questions page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await page.waitForSelector(SEARCH_INPUT, { timeout: 20000 });
  await page.waitForSelector('tbody tr', { timeout: 20000 });
  const before = await readShowing(page);
  await shot(page, 'unfiltered'); // 01-unfiltered.jpg (full viewport)
  await shotToolbar(page, 'toolbar-unfiltered');

  // --- Apply a column filter via nuqs URL state (Topic) ---
  r = await gotoRendered(page, `${QUESTIONS_URL}?topic=${encodeURIComponent(FILTER_TOPIC)}`);
  expect(r.rendered, `filtered page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await page.waitForSelector(SEARCH_INPUT, { timeout: 20000 });
  // wait for the filter to take effect: shown count drops below total
  await expect
    .poll(async () => (await readShowing(page)).shown, { timeout: 20000 })
    .toBeLessThan(before.total);
  const after = await readShowing(page);
  await shot(page, 'filtered'); // 02-filtered.jpg
  await shotToolbar(page, 'toolbar-filtered');

  console.log(`[15050] showing: unfiltered=${before.shown}/${before.total} filtered=${after.shown}/${after.total}`);

  // The filter IS active — fewer rows than unfiltered. (sanity: the repro is valid)
  expect(after.shown, 'filter did not reduce rows — repro invalid').toBeLessThan(before.total);
  expect(after.shown).toBeGreaterThan(0);

  // THE BUG (red→green): with a filter active there is no evident, state-reflective
  // indicator. The fix adds one tagged data-testid="active-filters-indicator".
  // Before fix: absent → this fails (expected repro). After fix: visible → passes.
  await expect(
    page.getByTestId('active-filters-indicator'),
    'no evident active-filter indicator while a filter is applied',
  ).toBeVisible();
});
