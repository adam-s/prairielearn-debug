import { writeFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-14837: the first pl-excalidraw canvas in the example question doesn't
// render because it uses height="900" (no CSS unit) → React applies height:900
// verbatim (invalid CSS) → 0-height container. The others use the "800px"
// default and render. We MEASURE each canvas (inline style + rendered height +
// whether Excalidraw actually drew a <canvas>) — geometry bug ⇒ measure, never eyeball.
//
// SHOT_PREFIX labels base vs fix. EXCAL_PREVIEW is the question preview path.

const PREFIX = process.env.SHOT_PREFIX ?? 'run';
const ART = process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/issue-14837/screenshots';
const PREVIEW = process.env.EXCAL_PREVIEW ?? '/pl/course_instance/1/instructor/question/1/preview';

test('excalidraw canvas heights', async ({ page, context }) => {
  test.setTimeout(120000);
  resetSteps();
  await setPersona(page, context, 'instructor');

  const r = await gotoRendered(page, PREVIEW);
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);

  // The roots are present server-side, but the buggy first one is 0-height (hidden),
  // so wait for them ATTACHED, not visible. Then wait for a working Excalidraw
  // <canvas> to actually mount (the non-broken roots draw one).
  await page.locator('.excalidraw-root').first().waitFor({ state: 'attached' });
  await page.locator('.excalidraw-root canvas').first().waitFor({ state: 'attached', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3000);

  // Measure each excalidraw-root: the styled wrapper div (inline style height),
  // its rendered height, and whether a non-zero <canvas> exists inside.
  const measures = await page.evaluate(() => {
    const roots = Array.from(document.querySelectorAll('.excalidraw-root'));
    return roots.map((root, i) => {
      // the wrapper div React renders with style={{width,height}} — first div with an inline height
      const wrapper = root.querySelector('div[style*="height"]') as HTMLElement | null;
      const canvas = root.querySelector('canvas') as HTMLCanvasElement | null;
      const cRect = canvas?.getBoundingClientRect();
      return {
        index: i,
        wrapperStyleHeight: wrapper?.style.height ?? null,
        wrapperStyleWidth: wrapper?.style.width ?? null,
        wrapperRenderedHeight: wrapper ? Math.round(wrapper.getBoundingClientRect().height) : null,
        hasCanvas: !!canvas,
        canvasRenderedHeight: cRect ? Math.round(cRect.height) : 0,
      };
    });
  });

  const summary = { prefix: PREFIX, count: measures.length, measures };
  writeFileSync(`${ART}/${PREFIX}-measures.json`, JSON.stringify(summary, null, 2));
  console.log('EXCAL_MEASURES', JSON.stringify(summary));

  // Viewport shot at the top: "Draw something" heading + the first-canvas area.
  // In base the first canvas is collapsed (heading is immediately followed by the
  // next section); with the fix it's a tall drawing surface.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await shot(page, `${PREFIX}-top`);
});
