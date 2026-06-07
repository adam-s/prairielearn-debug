import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';
import { writeFileSync } from 'node:fs';

// issue-4690 — pl-vector label offset overlaps the shaft for up-left vectors.
//
// We render exampleCourse/questions/element/vectorLabelQuadrants (one labeled
// pl-vector per direction, angles 0..315 + reporter range 150/210), screenshot
// each <canvas>, and MEASURE label-vs-shaft overlap from the canvas pixels.
//
// VARIANT is set via PL_ARTIFACTS_DIR suffix by run-journey.sh; we also tag the
// measurements file with it so before/after are kept separate.

const VARIANT = (process.env.PL_ARTIFACTS_DIR ?? '').includes('after-fix')
  ? 'after-fix'
  : 'before';

test('reproduce: pl-vector label offset across all directions', async ({ page, context }) => {
  resetSteps();
  test.setTimeout(180_000);

  // 1. Instructor persona.
  await setPersona(page, context, 'instructor');

  // 2. Open the repro question preview directly. qid is
  //    element/vectorLabelQuadrants; in the golden exampleCourse DB it syncs to a
  //    stable numeric id. We resolve the id from the env (set by setup) or fall
  //    back to the known id, then render-gate on the actual drawn canvases.
  const QID_NUM = process.env.PL_Q4690_ID ?? '145';
  const previewUrl = `/pl/course_instance/1/instructor/question/${QID_NUM}/preview`;
  const r = await gotoRendered(page, previewUrl);
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);

  // pl-drawing renders each <pl-drawing> into a <canvas>. Gate: wait until every
  // canvas has actually drawn (non-blank) AND the MathJax label image has loaded.
  // The label is an SVG fabric.Image; we poll until canvases stop being blank.
  await page.waitForSelector('canvas', { timeout: 60_000 });
  const nCanvas = await page.locator('canvas').count();
  expect(nCanvas, 'expected several drawing canvases').toBeGreaterThanOrEqual(10);

  // Render-gate: every canvas must have non-blank pixels (the vector + label drawn).
  await page.waitForFunction(
    () => {
      const canvases = Array.from(document.querySelectorAll('canvas')) as HTMLCanvasElement[];
      if (canvases.length === 0) return false;
      return canvases.every((c) => {
        const ctx = c.getContext('2d');
        if (!ctx || c.width === 0) return false;
        const { data } = ctx.getImageData(0, 0, c.width, c.height);
        let nonBlank = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 10) nonBlank++;
        return nonBlank > 200; // arrow + label present
      });
    },
    { timeout: 60_000 },
  );
  // Give MathJax label SVGs a beat to finish compositing.
  await page.waitForTimeout(1500);

  await shot(page, `${VARIANT}-all-directions`, { fullPage: true });

  // 4. MEASURE overlap per direction. For each direction wrapper we read its canvas
  //    pixels and compute: (a) the label's bounding box (the cluster of dark pixels
  //    NOT on the straight shaft line), and (b) whether label pixels fall on/near
  //    the shaft segment from tail(80,80) to head. We approximate "label overlaps
  //    shaft" by counting dark pixels within 6px of the shaft line that lie BEYOND
  //    the arrow head region in the label area. Simpler + robust: count dark pixels
  //    in the 1px-wide band along the shaft beyond what the bare arrow would produce.
  //
  //    The cleanest discriminator that matches the human-visible bug: the label box
  //    center relative to the head. A correct label is OUTSIDE the shaft; a broken
  //    one sits back over it. We compute the label centroid and the head point, then
  //    report the signed projection of (labelCentroid - head) onto the vector
  //    direction. NEGATIVE projection = label sits BACK toward the tail (over the
  //    shaft) = the bug.
  const measurements = await page.evaluate(() => {
    const out: Record<string, any> = {};
    const wrappers = Array.from(document.querySelectorAll('[data-dir]')) as HTMLElement[];
    for (const w of wrappers) {
      const dir = w.getAttribute('data-dir')!;
      const canvas = w.querySelector('canvas') as HTMLCanvasElement | null;
      if (!canvas) {
        out[dir] = { error: 'no canvas' };
        continue;
      }
      const ctx = canvas.getContext('2d')!;
      const W = canvas.width;
      const H = canvas.height;
      const { data } = ctx.getImageData(0, 0, W, H);

      // device pixel ratio: pl-drawing scales the canvas by renderScale. Tail is at
      // CSS (80,80) in a 160x160 logical canvas. Compute scale from canvas vs CSS.
      const cssW = canvas.clientWidth || 160;
      const scale = W / cssW;
      const angleDeg = Number(dir.replace(/^a/, ''));
      const a = (Math.PI * angleDeg) / 180;
      const tail = { x: 80 * scale, y: 80 * scale };
      const head = { x: tail.x + 70 * scale * Math.cos(a), y: tail.y + 70 * scale * Math.sin(a) };

      // Collect dark pixels.
      const dark: Array<{ x: number; y: number }> = [];
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          const alpha = data[i + 3];
          const lum = (data[i] + data[i + 1] + data[i + 2]) / 3;
          if (alpha > 40 && lum < 200) dark.push({ x, y });
        }
      }

      // Distance from a point to the shaft SEGMENT (tail..head).
      const segDist = (p: { x: number; y: number }) => {
        const vx = head.x - tail.x;
        const vy = head.y - tail.y;
        const wx = p.x - tail.x;
        const wy = p.y - tail.y;
        const c1 = vx * wx + vy * wy;
        const c2 = vx * vx + vy * vy;
        let t = c2 > 0 ? c1 / c2 : 0;
        t = Math.max(0, Math.min(1, t));
        const px = tail.x + t * vx;
        const py = tail.y + t * vy;
        return Math.hypot(p.x - px, p.y - py);
      };

      // Label pixels = dark pixels FAR from the shaft segment+arrowhead. The arrow
      // (shaft + head) all lie within ~ (arrowhead half-width) of the segment. The
      // label is a separate cluster. Use a generous shaft band of 8*scale px to
      // exclude the arrow, what's left is the label.
      const band = 9 * scale;
      const labelPx = dark.filter((p) => segDist(p) > band);
      // Of the label pixels, how many are still close to the (infinite) shaft LINE
      // and between tail and head along it → those are the OVERLAP (label crossing
      // the shaft). We measure label-shaft intersection: label pixels whose distance
      // to the segment is <= overlapBand are "intersecting".
      const overlapBand = 5 * scale;
      // Recompute using ALL dark pixels minus the arrow corridor is hard; instead:
      // intersection = label-cluster pixels that come within overlapBand of the
      // segment. Since labelPx excludes the band, expand: count dark pixels that are
      // (a) within overlapBand of the segment AND (b) part of the label cluster.
      // Approximate label cluster centroid first.
      let cx = 0;
      let cy = 0;
      for (const p of labelPx) {
        cx += p.x;
        cy += p.y;
      }
      const n = labelPx.length || 1;
      cx /= n;
      cy /= n;

      // Signed projection of (labelCentroid - head) onto unit vector direction.
      // POSITIVE = label is beyond the head (outward, good).
      // NEGATIVE = label sits back toward the tail (over the shaft, the BUG).
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const proj = (cx - head.x) * ux + (cy - head.y) * uy;

      // Overlap metric: how many dark pixels lie within overlapBand of the shaft
      // segment beyond the arrowhead zone near the head — i.e. label-on-shaft.
      // We count dark pixels within overlapBand of the segment, restricted to the
      // region NEAR the label centroid (within 1.2*label spread), excluding the
      // immediate head neighborhood.
      let overlapCount = 0;
      for (const p of dark) {
        const d = segDist(p);
        if (d <= overlapBand) {
          // is it near the label centroid (not just the bare shaft)?
          const dl = Math.hypot(p.x - cx, p.y - cy);
          if (dl < 22 * scale) overlapCount++;
        }
      }

      out[dir] = {
        angleDeg,
        scale: Number(scale.toFixed(2)),
        head: { x: Math.round(head.x), y: Math.round(head.y) },
        labelCentroid: { x: Math.round(cx), y: Math.round(cy) },
        labelPixelCount: labelPx.length,
        projOntoDir: Number(proj.toFixed(1)),
        overlapCount,
        cosAngle: Number(Math.cos(a).toFixed(3)),
      };
    }
    return out;
  });

  const path = `/tmp/prairielearn-debug/issue-4690/measurements-${VARIANT}.json`;
  writeFileSync(path, JSON.stringify(measurements, null, 2));
  console.log(`MEASUREMENTS-${VARIANT}:`, JSON.stringify(measurements, null, 2));

  // Pixel-perfect regression check. For every DIAGONAL direction (|cos|≈0.7..0.87,
  // where the shaft axis has a clear along/across split), the label must sit on the
  // OUTWARD side of the head — i.e. projOntoDir >= 0. Before the fix, the up/left
  // directions (135,150,180,210,225) are NEGATIVE (label pulled back over the shaft);
  // after the fix all are >= 0. We log a verdict per direction and, on the after-fix
  // run, assert it — RED before, GREEN after.
  const diagonals = ['a045', 'a135', 'a150', 'a210', 'a225', 'a315'];
  const verdict: Record<string, { proj: number; outward: boolean }> = {};
  for (const d of diagonals) {
    const m = measurements[d];
    if (m && typeof m.projOntoDir === 'number') {
      verdict[d] = { proj: m.projOntoDir, outward: m.projOntoDir >= 0 };
    }
  }
  console.log(`VERDICT-${VARIANT}:`, JSON.stringify(verdict));
  const broken = Object.entries(verdict)
    .filter(([, v]) => !v.outward)
    .map(([d, v]) => `${d}(proj=${v.proj})`);
  if (VARIANT === 'after-fix') {
    expect(
      broken,
      `after fix, these directions still overlap the shaft (proj<0): ${broken.join(', ')}`,
    ).toEqual([]);
  } else {
    // Document the reproduction: at least the reporter's up-left range must be broken.
    console.log(`BEFORE-FIX broken directions: ${broken.join(', ') || '(none — repro failed!)'}`);
    expect(broken.length, 'expected the bug to reproduce (some diagonals overlap)').toBeGreaterThan(0);
  }

  // Screenshot each direction wrapper individually for the before/after gallery.
  for (const dir of ['a045', 'a135', 'a150', 'a225', 'a315']) {
    const w = page.locator(`[data-dir="${dir}"]`);
    if (await w.count()) {
      const box = await w.boundingBox();
      if (box) {
        await page.screenshot({
          path: `/tmp/prairielearn-debug/issue-4690/screenshots${VARIANT === 'after-fix' ? '-after-fix' : ''}/zoom-${dir}.png`,
          clip: { x: box.x, y: box.y, width: box.width, height: box.height },
        });
      }
    }
  }
});
