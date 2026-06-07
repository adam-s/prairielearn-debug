import path from 'node:path';
import fs from 'node:fs';

import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-12515: Instructor question view README hide persistence.
//
// Bug: collapsing (hiding) the README on the instructor question preview does not
// persist — loading a new variant or reloading the page re-expands it.
//
// We drive the REAL instructor preview page (the README card only renders there),
// collapse the README, reload, and check whether it stays collapsed.
//
// Hydration note: the collapse toggle is Bootstrap (loaded by the application.ts
// bundle) + question.ts. We wait for the toggle to exist and RETRY the click until
// the collapse actually takes effect (body loses `.show`) before asserting — a
// pre-hydration click is silently lost (see journey-run skill).

// PL_ARTIFACTS_DIR is `<root>/screenshots[-variant]`; question-id.txt is in <root>.
const ARTIFACTS_ROOT = path.dirname(
  process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/issue-12515/screenshots',
);

function readQuestionId(file: string): string {
  const p = path.join(ARTIFACTS_ROOT, file);
  const id = fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim() : '';
  if (!id) throw new Error(`no question id in ${p} (did setup.sh run?)`);
  return id;
}

const README_BODY = '#readme-card-body';
const TOGGLE = 'button[data-bs-target="#readme-card-body"]';

/** True when the README body is expanded (Bootstrap `show` class present). */
async function readmeExpanded(page: import('@playwright/test').Page): Promise<boolean> {
  return await page.locator(README_BODY).evaluate((el) => el.classList.contains('show'));
}

/** Wait until the README card + its toggle are present and Bootstrap-wired. */
async function waitForReadmeHydrated(page: import('@playwright/test').Page): Promise<void> {
  await page.locator(README_BODY).waitFor({ state: 'attached', timeout: 15000 });
  await page.locator(TOGGLE).waitFor({ state: 'visible', timeout: 15000 });
  // give the application.ts bundle (Bootstrap collapse) time to wire up
  await page.waitForTimeout(600);
}

/** Click the toggle and RETRY until the expanded state flips to `want`. */
async function setReadmeExpanded(
  page: import('@playwright/test').Page,
  want: boolean,
): Promise<void> {
  for (let attempt = 0; attempt < 5; attempt++) {
    if ((await readmeExpanded(page)) === want) return;
    await page.locator(TOGGLE).click();
    try {
      await expect
        .poll(async () => await readmeExpanded(page), { timeout: 2000 })
        .toBe(want);
      return;
    } catch {
      // pre-hydration click likely lost — retry
    }
  }
  expect(await readmeExpanded(page), `README should be ${want ? 'expanded' : 'collapsed'}`).toBe(
    want,
  );
}

test('README hide persists across reload', async ({ page, context }) => {
  resetSteps();
  const questionId = readQuestionId('question-id.txt');
  const previewUrl = `/pl/course_instance/1/instructor/question/${questionId}/preview`;

  await setPersona(page, context, 'instructor');

  // 1. Open the preview — README starts expanded (server renders it `show`).
  const r = await gotoRendered(page, previewUrl);
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);
  await waitForReadmeHydrated(page);
  expect(await readmeExpanded(page), 'README should start expanded').toBe(true);
  await shot(page, 'readme-expanded-initial'); // 01

  // 2. Collapse (hide) the README.
  await setReadmeExpanded(page, false);
  expect(await readmeExpanded(page), 'README should be collapsed after toggle').toBe(false);
  await shot(page, 'readme-collapsed'); // 02

  // 3. Reload the page (same as loading a new variant — full page render).
  const r2 = await gotoRendered(page, previewUrl);
  expect(r2.rendered, `reload broken: ${r2.reason}`).toBe(true);
  await waitForReadmeHydrated(page);
  const expandedAfterReload = await readmeExpanded(page);
  await shot(page, 'readme-after-reload'); // 03

  // 4. THE ASSERTION: after reload the README should STILL be collapsed.
  //    Before the fix this FAILS (re-expanded); after the fix it PASSES.
  expect(
    expandedAfterReload,
    'BUG: README re-expanded after reload (hide state not persisted)',
  ).toBe(false);
});
