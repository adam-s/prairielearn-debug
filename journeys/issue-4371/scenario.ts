import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-4371: a math label with a trailing space ("$L$ is ") renders as "Lis"
// because Bootstrap's `.input-group-text` (display:flex) trims whitespace at the
// edge of the MathJax flex item. We render the real element and measure the
// pixel gap between the typeset math and the following word.

// Resolve the question's db id from the instructor questions JSON, so the path
// is robust to re-sync ordering (do not hardcode the numeric id).
async function previewPath(page: any): Promise<string> {
  const resp = await page.request.get(
    '/pl/course_instance/1/instructor/course_admin/questions/questions.json',
  );
  if (resp.ok()) {
    const data = await resp.json();
    const rows = Array.isArray(data) ? data : (data.questions ?? []);
    const row = rows.find((q: any) => q.qid === 'element/issue4371LabelSpace');
    if (row?.id) return `/pl/course_instance/1/instructor/question/${row.id}/preview`;
  }
  // Fallback: the id is stable within a fresh golden DB.
  return '/pl/course_instance/1/instructor/question/121/preview';
}

async function waitForMathJax(page: any) {
  await page.waitForFunction(() => document.querySelectorAll('mjx-container').length > 0, {
    timeout: 15000,
  });
  await page.waitForTimeout(300);
}

async function measureLabel(page: any, containerSelector: string) {
  return await page.evaluate((sel: string) => {
    const root = document.querySelector(sel) as HTMLElement | null;
    if (!root) return { found: false } as any;
    const label = root.querySelector('.input-group-text') as HTMLElement | null;
    if (!label) return { found: false } as any;
    const math = label.querySelector('mjx-container') as HTMLElement | null;
    let gapPx: number | null = null;
    let textAfter = '';
    if (math) {
      // Find the first text node after the math element and measure the gap from
      // the math's right edge to the FIRST NON-SPACE glyph in that text. With the
      // bug, the leading space collapses against the block-level mjx-container, so
      // the glyph sits flush against the math (gap ~0 -> "Lis"). With the fix the
      // space renders and the gap is a real space width (-> "L is").
      let t: ChildNode | null = math.nextSibling;
      while (t && t.nodeType !== Node.TEXT_NODE) t = t.nextSibling;
      if (t && t.nodeType === Node.TEXT_NODE) {
        const txt = t.textContent ?? '';
        textAfter = txt;
        const idx = txt.search(/\S/);
        if (idx >= 0) {
          const range = document.createRange();
          range.setStart(t, idx);
          range.setEnd(t, idx + 1);
          const glyphRect = range.getBoundingClientRect();
          const mathRect = math.getBoundingClientRect();
          gapPx = Math.round((glyphRect.left - mathRect.right) * 100) / 100;
        }
      }
    }
    return {
      found: true,
      hasMath: !!math,
      gapPx,
      textAfter,
      fullText: (label.textContent ?? '').replace(/ /g, '[sp]'),
    } as any;
  }, containerSelector);
}

test('reproduce issue-4371 math label spacing', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const path = await previewPath(page);
  const r = await gotoRendered(page, path);
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);
  await waitForMathJax(page);
  await shot(page, 'rendered-labels', { fullPage: true });

  const stringMath = await measureLabel(page, '#case-string-math');
  const symbolicMath = await measureLabel(page, '#case-symbolic-math');
  const stringNoSpace = await measureLabel(page, '#case-string-nospace');

  console.log('STRING-MATH   :', JSON.stringify(stringMath));
  console.log('SYMBOLIC-MATH :', JSON.stringify(symbolicMath));
  console.log('STRING-NOSPACE:', JSON.stringify(stringNoSpace));

  if (process.env.PL_VARIANT === 'after-fix') {
    expect(stringMath.gapPx, 'string-input math label gap should be a real space').toBeGreaterThan(2);
    expect(symbolicMath.gapPx, 'symbolic-input math label gap should be a real space').toBeGreaterThan(2);
  }
});
