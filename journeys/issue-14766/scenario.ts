import { writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-14766: in dark mode, the formula editor's contains-highlight (the box
// around the field containing the cursor) goes dark/illegible because mathlive's
// own @media (prefers-color-scheme: dark) sets --contains-highlight-background-color
// dark, overriding PL's light theme. We emulate dark mode, MEASURE the variable on
// the math-field, and screenshot a created fraction (cursor in a sub-field → the
// contains-highlight shows). SHOT_PREFIX labels base vs fix.

const PREFIX = process.env.SHOT_PREFIX ?? 'run';
const ART = process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/issue-14766/screenshots';
const PREVIEW = process.env.SYM_PREVIEW ?? '/pl/course_instance/1/instructor/question/141/preview';
const VARS = ['--contains-highlight-background-color', '--selection-background-color', '--caret-color'];

async function readVars(page) {
  return page.evaluate((vars) => {
    const mf = document.querySelector('math-field:not(.read-only)');
    if (!mf) return { found: false };
    const out = { found: true, host: {}, shadow: {}, box: null };
    const hostCS = getComputedStyle(mf);
    for (const v of vars) out.host[v] = hostCS.getPropertyValue(v).trim();
    // mathlive defines its vars inside the shadow DOM — read from a deep node
    // (custom properties inherit, so the resolved value shows there).
    const sr = mf.shadowRoot;
    if (sr) {
      const deep = sr.querySelector('.ML__contains-highlight, .ML__latex, .ML__mathlive, *');
      if (deep) {
        const cs = getComputedStyle(deep);
        for (const v of vars) out.shadow[v] = cs.getPropertyValue(v).trim();
      }
      // Find the element that actually paints the contains-highlight box: a node
      // with a non-transparent background inside the shadow tree.
      const all = Array.from(sr.querySelectorAll('*'));
      for (const el of all) {
        const bg = getComputedStyle(el).backgroundColor;
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
          out.box = { cls: el.getAttribute('class'), bg };
          break;
        }
      }
    }
    return out;
  }, VARS);
}

test('formula-editor dark-mode highlight', async ({ page, context }) => {
  test.setTimeout(120000);
  resetSteps();
  await page.emulateMedia({ colorScheme: 'dark' });
  await setPersona(page, context, 'instructor');

  const r = await gotoRendered(page, PREVIEW);
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);

  const mf = page.locator('math-field:not(.read-only)').first();
  await mf.waitFor({ state: 'visible' });
  await mf.scrollIntoViewIfNeeded();

  // Create a fraction so the cursor sits inside a sub-field (the contains-highlight).
  await mf.click();
  await page.waitForTimeout(200);
  await page.keyboard.type('1/2');
  await page.waitForTimeout(400);
  const darkVars = await readVars(page);
  await mf.screenshot({ path: `${ART}/${PREFIX}-field-dark.png` }).catch(() => {});

  // Light-mode reference values (what PL wants the dark mode to look like).
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(300);
  const lightVars = await readVars(page);
  await mf.screenshot({ path: `${ART}/${PREFIX}-field-light.png` }).catch(() => {});

  const summary = { prefix: PREFIX, darkVars, lightVars };
  writeFileSync(`${ART}/${PREFIX}-vars.json`, JSON.stringify(summary, null, 2));
  console.log('SYM_VARS', JSON.stringify(summary));
});
