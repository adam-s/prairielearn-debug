import { test } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #5919 — "Allow a zone with no questions".
// Drives the instructor Assessments list for the example course (XC 101 / SectionA),
// which contains the seeded "Empty Zone Planning Demo" assessment (tid=emptyZoneDemo,
// id=3) whose first zone has `"questions": []`.
//
// BEFORE the fix: sync rejects the empty zone → the assessment row carries
//   sync_errors → the list shows a red "Sync Errors" button (SyncProblemButton)
//   on that row; opening it reveals the `minItems` message.
// AFTER the fix:  sync is clean → no sync-error button; the assessment renders
//   normally with both zone titles.
//
// Pass PL_EXPECT_BANNER=1 to assert the banner IS present (before-fix), or
// PL_EXPECT_BANNER=0 to assert it is ABSENT (after-fix). Render-gated either way.

const COURSE_INSTANCE_ID = 1; // SectionA
const ASSESSMENTS_PATH = `/pl/course_instance/${COURSE_INSTANCE_ID}/instructor/instance_admin/assessments`;
const EXPECT_BANNER = process.env.PL_EXPECT_BANNER !== '0';

test('empty-zone sync status (instructor)', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const list = await gotoRendered(page, ASSESSMENTS_PATH);
  console.log('assessments list render:', JSON.stringify(list));
  if (!list.rendered) throw new Error(`assessments list did not render: ${list.reason}`);

  // Render-gate on real content: the assessments table must be present.
  await page.locator('table').first().waitFor({ state: 'visible', timeout: 15000 });
  // And the seeded assessment's row link must exist in the DOM (its title may be
  // null/blank on base, so gate on the href, not visibility of the text).
  await page
    .locator('a[href$="/instructor/assessment/3/"]')
    .first()
    .waitFor({ state: 'attached', timeout: 15000 });

  const syncErrorBtn = page.locator('button[data-bs-title="Sync Errors"]');
  const bannerCount = await syncErrorBtn.count();
  console.log('sync-error buttons on page:', bannerCount, 'expectBanner:', EXPECT_BANNER);

  if (EXPECT_BANNER) {
    if (bannerCount === 0) throw new Error('expected a Sync Errors button but found none');
    // Open the popover so the screenshot shows the actual error text. Scroll the
    // row into view and capture viewport-only so the before/after frame the same row.
    await syncErrorBtn.first().scrollIntoViewIfNeeded();
    await syncErrorBtn.first().click();
    await page.locator('.popover').first().waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(400);
    await shot(page, 'assessments-list-sync-error', { fullPage: false });
  } else {
    if (bannerCount !== 0) {
      throw new Error(`expected NO Sync Errors button but found ${bannerCount}`);
    }
    // Gate the clean state on the empty-zone assessment's title now rendering,
    // and scroll its row into view so the before/after frame the same row.
    const cleanRow = page.getByText('Empty Zone Planning Demo', { exact: false }).first();
    await cleanRow.waitFor({ state: 'visible', timeout: 15000 });
    await cleanRow.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    // Viewport-only so the scrolled-to emptyZoneDemo row is framed (fullPage
    // captures top-to-bottom and would render the page top instead).
    await shot(page, 'assessments-list-clean', { fullPage: false });
  }
});
