import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-805: a question whose file() raises. On the instructor preview page the
// resulting course issue must be visible. The bug: a plain refresh generates a
// NEW variant (no variant_id in the URL) whose file() hasn't run, so the error
// recorded against the PREVIOUS variant is never shown.
//
// This scenario asserts the CORRECT (post-fix) behavior, so it FAILS on the
// base (broken) code and PASSES with the fix:
//   - a fresh GET to /preview redirects to ?variant_id=<V> (variant pinned)
//   - after the file() error is triggered, refreshing re-shows the SAME variant
//     and the "Error creating file" panel is visible.
//
// The broken-state "before" screenshots were captured on the base run
// (01/02 = refresh shows a new variant with no error panel).

async function findBrokenQuestionPreviewUrl(page): Promise<string> {
  const r = await gotoRendered(page, '/pl/course/2/course_admin/questions');
  expect(r.rendered, `questions list broken: ${r.reason} (http ${r.status})`).toBe(true);
  const link = page.locator('a', { hasText: 'brokenDynamicFile' }).first();
  const titleLink = page.locator('a', { hasText: 'file() that raises' }).first();
  const href = (await link.count())
    ? await link.getAttribute('href')
    : await titleLink.getAttribute('href');
  if (!href) throw new Error('could not find brokenDynamicFile in questions list');
  const m = href.match(/\/question\/(\d+)/);
  if (!m) throw new Error(`unexpected question href: ${href}`);
  return `/pl/course/2/question/${m[1]}/preview`;
}

test('fixed: file() error stays visible across refresh on instructor preview', async ({
  page,
  context,
}) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const previewPath = await findBrokenQuestionPreviewUrl(page);

  // 1. Fresh load (no variant_id). With the fix, this redirects to
  //    ?variant_id=<V1>; the browser lands on the pinned URL.
  const r1 = await gotoRendered(page, previewPath);
  expect(r1.rendered, `preview broken: ${r1.reason} (http ${r1.status})`).toBe(true);

  // FIX ASSERTION A: the URL now carries a pinned variant_id.
  const url1 = new URL(page.url());
  const pinnedVariantId = url1.searchParams.get('variant_id');
  expect(pinnedVariantId, 'fresh /preview should redirect with variant_id pinned (the fix)').toBeTruthy();

  const variantId = await page.locator('.question-container').first().getAttribute('data-variant-id');
  expect(variantId).toBe(pinnedVariantId);
  const fileHref = await page.locator('a[download]').first().getAttribute('href');
  expect(fileHref, 'no dynamic file link on page').toBeTruthy();
  await shot(page, 'fixed-fresh-pinned'); // 01 (after-fix)

  // 2. Trigger the file() error → course issue recorded against V1.
  //    The route responds 500 and may reset the connection mid-stream
  //    ("socket hang up"); the server-side issue is recorded regardless, so we
  //    swallow any client-side read error here.
  const fileUrl = fileHref!.startsWith('http')
    ? fileHref!
    : new URL(fileHref!, page.url()).toString();
  try {
    await page.request.get(fileUrl, { failOnStatusCode: false, timeout: 15000 });
  } catch {
    // socket hang up from the 500 — the issue is still recorded server-side.
  }
  await page.waitForTimeout(800);

  // 3. Refresh = re-navigate to the URL the browser landed on (the pinned
  //    ?variant_id=V1, exactly what pressing the browser refresh button sends).
  //    With the fix this re-shows the SAME V1, so the error is visible.
  const r2 = await gotoRendered(page, page.url());
  expect(r2.rendered).toBe(true);
  const variantId2 = await page.locator('.question-container').first().getAttribute('data-variant-id');

  // FIX ASSERTION B: refresh preserves the variant (the core of the fix).
  expect(variantId2, 'refresh should re-show the SAME variant (the fix)').toBe(variantId);

  // FIX ASSERTION C: the file() error is now visible on the refreshed page.
  await expect(page.getByText(/Error creating file/i).first()).toBeVisible();
  await shot(page, 'fixed-refresh-shows-error'); // 02 (after-fix)
});
