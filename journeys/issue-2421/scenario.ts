import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import {
  setPersona,
  gotoRendered,
  shot,
  resetSteps,
} from '@pldebug/dev-tools/journey';

// issue-2421: a long unbroken token in an external-grader test-result card title overflows
// the card border. The bug is pure CSS layout of the markup produced by
//   apps/prairielearn/elements/pl-external-grader-results/pl-external-grader-results.mustache
//
// The external grader cannot run here (no grader-host / DIND) and its only role is to emit a
// results JSON with a long test `name`. So we reproduce the *rendered surface* faithfully:
//  1. render-fragment.py renders the ACTUAL served .mustache (same chevron call render() uses)
//     into /tmp/prairielearn-debug/issue-2421/fragment-{before,after}.html — the genuine markup.
//  2. here we load a real PL page (Bootstrap 5 + local.css are on every PL page), inject that
//     real fragment into a width-constrained container that mimics the question card body, and
//     screenshot. The real Bootstrap + PL stylesheets draw it; nothing is mocked.
// Editing the .mustache in the worktree changes fragment-*.html automatically, so before/after
// reflect the real template change.

const HOST_ARTIFACTS = '/tmp/prairielearn-debug/issue-2421';
// run-journey writes screenshots to screenshots<-variant>; derive the variant from that path
// so `--variant after-fix` flips us to the after-fix assertions without extra env wiring.
const SHOT_DIR = process.env.PL_ARTIFACTS_DIR || '';
const VARIANT = SHOT_DIR.includes('after-fix') ? 'after-fix' : 'before';
const CONTAINER_W = 760; // mimic the question card content width from the reporter's screenshot

test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  // Any rendered PL page carries Bootstrap 5 + local.css. Use the course-instance home.
  const r = await gotoRendered(page, '/pl/course_instance/1/instructor');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);

  // Read the GENUINE served-template output produced by render-fragment.py (setup.sh).
  const fragmentPath = `${HOST_ARTIFACTS}/fragment.html`;
  const fragment = readFileSync(fragmentPath, 'utf-8');

  // The element's own stylesheet (pl-external-grader-results.css) is only loaded on pages
  // that use the element; this page doesn't. Load it explicitly so the element's scoped
  // rules (the fix lives there) apply to the injected fragment — faithful to a real render.
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/pl/static/elements/pl-external-grader-results/pl-external-grader-results.css';
      link.onload = () => resolve();
      link.onerror = () => resolve();
      document.head.appendChild(link);
    });
  });

  await page.evaluate(
    ({ html, w }) => {
      const host = document.createElement('div');
      host.id = 'repro-host';
      host.style.cssText =
        'position:fixed;top:0;left:0;right:0;background:#fff;z-index:99999;padding:16px;';
      // Red border marks the container edge; the card-body wrapper mimics the question panel.
      host.innerHTML =
        `<div style="max-width:${w}px;border:2px solid #d33;"><div class="card-body">${html}</div></div>` +
        `<div style="max-width:${w}px;color:#d33;font:12px sans-serif;">red border = container edge (${w}px)</div>`;
      document.body.appendChild(host);
    },
    { html: fragment, w: CONTAINER_W },
  );

  await page.waitForTimeout(150);
  await shot(page, `grader-results-${VARIANT}`, { fullPage: false });

  // Measure: does any test-card title overflow its own card horizontally?
  const overflow = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('#repro-host .card'));
    return cards.map((c) => {
      const title = c.querySelector('.card-title') as HTMLElement;
      const cardRect = c.getBoundingClientRect();
      const titleRect = title.getBoundingClientRect();
      return {
        text: (title.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 28),
        cardWidth: Math.round(cardRect.width),
        titleScrollWidth: title.scrollWidth,
        titleClientWidth: title.clientWidth,
        // title's painted right edge crosses the card's right edge
        overflowsCard: Math.round(titleRect.right) > Math.round(cardRect.right) + 1,
        // title content wider than its own box (horizontal scroll inside the flex item)
        titleOverflowsSelf: title.scrollWidth > title.clientWidth + 1,
      };
    });
  });
  console.log('OVERFLOW_REPORT', JSON.stringify(overflow, null, 2));

  const longCard = overflow[overflow.length - 1]; // last card has the long token
  if (VARIANT === 'after-fix') {
    expect(longCard.overflowsCard, 'long token must NOT overflow its card after fix').toBe(false);
    expect(
      longCard.titleOverflowsSelf,
      'title must not horizontally overflow itself after fix',
    ).toBe(false);
    // sanity: normal-text cards still fine
    expect(overflow[0].overflowsCard, 'normal card unaffected').toBe(false);
  } else {
    // BEFORE: prove the bug reproduces
    expect(longCard.overflowsCard, 'long token SHOULD overflow before fix').toBe(true);
  }
});
