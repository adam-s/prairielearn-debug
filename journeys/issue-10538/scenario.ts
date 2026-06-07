import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-10538 — inline pl-multiple-choice (radio) does not flow inline with the
// adjacent HTML text inside a <p>. Root cause hypothesis: the inline radio template
// renders <div class="form-check…"> wrappers; a <div> inside a <p> triggers the
// browser's HTML "tag omission" rule, auto-closing the <p> before the choices and
// kicking them out of the prompt's inline flow. pl-integer-input display="inline"
// (renders only inline tags) is the control: it stays on one line.
//
// METRIC: for each line (#mc-line, #int-line) we measure the vertical gap between
// the top of the prompt text ("The slope of the line is") and the top of the input
// widget (radio group / number input). Inline => small gap (same line). Broken =>
// the widget drops to a new line => large gap (~one line-height).

const ART = process.env.PL_ARTIFACTS_DIR || '';
// preview-url.txt is written by setup.sh into the bind-mounted artifacts dir.
// screenshots dir is <artifacts>/screenshots[-variant]; the file is one level up.
function readPreviewUrl(): string {
  const candidates = [
    `${ART}/../preview-url.txt`,
    `/tmp/prairielearn-debug/issue-10538/preview-url.txt`,
  ];
  for (const c of candidates) {
    try {
      const v = fs.readFileSync(c, 'utf-8').trim();
      if (v.startsWith('/pl/')) return v;
    } catch {
      /* try next */
    }
  }
  throw new Error('preview-url.txt not found / empty — did setup.sh run?');
}

test('reproduce inline MC alignment', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const previewUrl = readPreviewUrl();
  const r = await gotoRendered(page, previewUrl);
  expect(r.rendered, `question preview broken: ${r.reason} (http ${r.status})`).toBe(true);

  // Render-gate on the actual subjects: the radio input and the number input must
  // be present and drawn before we measure/screenshot.
  const radio = page.locator('#mc-line input[type="radio"]').first();
  const numInput = page.locator('#int-line input').first();
  await radio.waitFor({ state: 'visible', timeout: 30_000 });
  await numInput.waitFor({ state: 'visible', timeout: 30_000 });

  // Measure the vertical gap between prompt-text top and widget top for each line.
  // We locate the prompt text node's rect via a Range around its leading text.
  const measure = await page.evaluate(() => {
    function lineTextTop(containerId: string): number | null {
      const el = document.getElementById(containerId);
      if (!el) return null;
      // Find the text node that contains "slope of the line is".
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if (node.textContent && node.textContent.includes('slope of the line is')) {
          const range = document.createRange();
          range.selectNodeContents(node);
          const rect = range.getBoundingClientRect();
          return rect.top;
        }
      }
      return null;
    }
    function widgetTop(sel: string): number | null {
      const el = document.querySelector(sel) as HTMLElement | null;
      if (!el) return null;
      return el.getBoundingClientRect().top;
    }
    function paragraphHeight(containerId: string): number | null {
      const p = document.querySelector(`#${containerId} p`) as HTMLElement | null;
      if (!p) return null;
      return p.getBoundingClientRect().height;
    }
    const mcTextTop = lineTextTop('mc-line');
    const mcRadioTop = widgetTop('#mc-line input[type="radio"]');
    const intTextTop = lineTextTop('int-line');
    const intInputTop = widgetTop('#int-line input');
    // Does the prompt text node have a <div> among its following siblings inside <p>?
    // (i.e., did a block-level wrapper land inside the paragraph)
    const mcP = document.querySelector('#mc-line p');
    const mcHasDivInP = mcP ? mcP.querySelector('div') !== null : null;
    const intP = document.querySelector('#int-line p');
    const intHasDivInP = intP ? intP.querySelector('div') !== null : null;
    return {
      mcTextTop,
      mcRadioTop,
      mcGap: mcTextTop != null && mcRadioTop != null ? mcRadioTop - mcTextTop : null,
      intTextTop,
      intInputTop,
      intGap: intTextTop != null && intInputTop != null ? intInputTop - intTextTop : null,
      mcParagraphHeight: paragraphHeight('mc-line'),
      intParagraphHeight: paragraphHeight('int-line'),
      mcHasDivInP,
      intHasDivInP,
    };
  });

  console.log('[issue-10538] alignment measurement:', JSON.stringify(measure, null, 2));
  fs.writeFileSync(
    `${ART}/measure-${process.env.PL_VARIANT || 'before'}.json`,
    JSON.stringify(measure, null, 2),
  );

  await shot(page, 'inline-mc-vs-integer'); // full line comparison
  await page.locator('#mc-line').scrollIntoViewIfNeeded();
  await shot(page, 'mc-line', { fullPage: false });
  await page.locator('#int-line').scrollIntoViewIfNeeded();
  await shot(page, 'int-line', { fullPage: false });

  // The integer-input control: prompt and widget share a line (small gap).
  // If the MC is aligned the SAME way, its gap is comparably small.
  // On the bug, mcGap >> intGap (the radio dropped to a new line).
  const variant = process.env.PL_VARIANT || 'before';
  if (variant === 'after-fix') {
    // After fix: MC must flow inline just like the integer input.
    expect(measure.intGap, 'integer-input gap should be small (inline)').not.toBeNull();
    expect(measure.mcGap, 'MC gap should be small (inline) after fix').not.toBeNull();
    // Allow generous tolerance: aligned means within ~half a line-height of the control.
    expect(Math.abs((measure.mcGap as number) - (measure.intGap as number))).toBeLessThan(12);
    expect(measure.mcHasDivInP, 'no <div> should remain inside the <p> after fix').toBe(false);
  }
});
