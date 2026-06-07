import { readFileSync } from 'node:fs';

import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-10523: the "Change total points" / "Change total percentage score" edit
// popovers on the instructor assessment-instance page use the Bootstrap-4 class
// `input-group-addon` (removed in Bootstrap 5), so the trailing `/<max>` and `%`
// addon renders unstyled. Render the REAL popover and screenshot it.
//
// VARIANT marker for filenames: '' on the broken run, '-after-fix' on verify.
const VARIANT = process.env.PL_SHOT_SUFFIX ?? '';

const ARTIFACTS = process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/issue-10523/screenshots';
// setup.sh writes the seeded assessment_instance id into the shared artifacts root.
const SEED_FILE =
  (process.env.PL_ARTIFACTS_DIR
    ? process.env.PL_ARTIFACTS_DIR.replace(/\/screenshots.*$/, '')
    : '/tmp/prairielearn-debug/issue-10523') + '/seed-instance-id.txt';

function seededInstanceId(): string {
  const id = readFileSync(SEED_FILE, 'utf8').trim();
  if (!/^\d+$/.test(id)) throw new Error(`bad seeded instance id from ${SEED_FILE}: "${id}"`);
  return id;
}

/**
 * Open the popover for `buttonId`, wait for it to actually render (hydration is
 * async — a pre-hydration click is dropped, so retry until `.popover` appears),
 * then return a locator for the popover element.
 */
async function openPopover(page: import('@playwright/test').Page, buttonId: string) {
  const btn = page.locator(`#${buttonId}`);
  await expect(btn, `edit button #${buttonId} present`).toBeVisible();
  // Bootstrap adds `.show` once the popover has finished its fade-in transition.
  const popover = page.locator('.popover.show');
  for (let attempt = 0; attempt < 12; attempt++) {
    await btn.click();
    try {
      await popover.waitFor({ state: 'visible', timeout: 1200 });
      // Wait for the popover body (the injected form) to be present + fully faded in.
      await popover.locator('.input-group').first().waitFor({ state: 'visible', timeout: 1200 });
      await expect(popover).toHaveCSS('opacity', '1');
      return popover;
    } catch {
      // pre-hydration click likely lost; small settle then retry
      await page.waitForTimeout(500);
    }
  }
  throw new Error(`popover for #${buttonId} never rendered (hydration?)`);
}

/** Dismiss any open popover by re-clicking its trigger (Bootstrap toggles). */
async function closePopover(page: import('@playwright/test').Page, buttonId: string) {
  const open = page.locator('.popover');
  for (let attempt = 0; attempt < 8 && (await open.count()) > 0; attempt++) {
    await page.locator(`#${buttonId}`).click(); // toggle off
    await page.waitForTimeout(300);
  }
  await expect(page.locator('.popover')).toHaveCount(0);
}

/** Diagnostics: what the addon span looks like, computed-style + class. */
async function describeAddon(popover: import('@playwright/test').Locator) {
  const addon = popover.locator('.input-group > span').first();
  await expect(addon, 'addon span present in popover').toBeVisible();
  return await addon.evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      text: el.textContent?.trim(),
      className: el.className,
      hasInputGroupText: el.classList.contains('input-group-text'),
      hasInputGroupAddon: el.classList.contains('input-group-addon'),
      // BS5 .input-group-text has a visible grey background + border + padding.
      backgroundColor: cs.backgroundColor,
      borderTopWidth: cs.borderTopWidth,
      paddingLeft: cs.paddingLeft,
      display: cs.display,
    };
  });
}

test('reproduce 10523 popover styling', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const aiId = seededInstanceId();
  const url = `/pl/course_instance/1/instructor/assessment_instance/${aiId}`;
  const r = await gotoRendered(page, url);
  expect(r.rendered, `instance page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, `instance-page${VARIANT}`, { artifactsDir: ARTIFACTS });

  // --- Total POINTS popover ---
  const pointsPop = await openPopover(page, 'editTotalPointsButton');
  const pointsAddon = await describeAddon(pointsPop);
  console.log('POINTS addon:', JSON.stringify(pointsAddon));
  await shot(page, `points-popover${VARIANT}`, { artifactsDir: ARTIFACTS });
  // tight shot of just the popover element for a clean before/after
  await pointsPop.screenshot({ path: `${ARTIFACTS}/points-popover-el${VARIANT}.jpg`, type: 'jpeg', quality: 70 });
  // close before opening the next
  await closePopover(page, 'editTotalPointsButton');

  // --- Total SCORE % popover ---
  const scorePop = await openPopover(page, 'editTotalScorePercButton');
  const scoreAddon = await describeAddon(scorePop);
  console.log('SCORE addon:', JSON.stringify(scoreAddon));
  await shot(page, `score-popover${VARIANT}`, { artifactsDir: ARTIFACTS });
  await scorePop.screenshot({ path: `${ARTIFACTS}/score-popover-el${VARIANT}.jpg`, type: 'jpeg', quality: 70 });

  // ---- Assertions: the addon must be a proper BS5 input-group-text. ----
  // On the BROKEN code these FAIL (class is input-group-addon, unstyled);
  // on the FIXED code they PASS.
  for (const a of [pointsAddon, scoreAddon]) {
    expect(a.hasInputGroupText, `addon should use input-group-text (got "${a.className}")`).toBe(
      true,
    );
    expect(a.hasInputGroupAddon, `addon should NOT use removed BS4 input-group-addon`).toBe(false);
    // A styled addon has a non-transparent background and a real border.
    expect(a.backgroundColor, `addon should have a visible background`).not.toBe(
      'rgba(0, 0, 0, 0)',
    );
    expect(parseFloat(a.borderTopWidth), `addon should have a border`).toBeGreaterThan(0);
  }
});
