# Description

**What this fixes:** A `pl-vector` / `pl-double-headed-vector` text label is drawn on top of the arrow shaft when the vector points up and/or to the left; this places the label just outside the head, clear of the shaft, in every direction.

**Before / after** (one labeled `pl-vector` per direction, shared tail, `label="F"`):

![all directions before vs after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-4690/evidence-assets/all-directions-before-after.png)
*Left (before): the label overlaps the shaft for angles 135/180/225/270 (head left/up of the tail). Right (after): every label sits clear of the shaft; the right/down vectors (0/45/315) are unchanged.*

| Before | After |
| --- | --- |
| ![225 before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-4690/evidence-assets/zoom225-before-after.png) | |
| *Angle 225 (the reporter's up-left case): "F" is drawn over the shaft → after, "F" sits at the upper-left of the head.* | |
| ![135 before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-4690/evidence-assets/zoom135-before-after.png) | |
| *Angle 135: "F" sits on the arrowhead → after, "F" sits clear to the lower-left.* | |

**Upstream issue:** [`PrairieLearn/PrairieLearn#4690`](https://github.com/PrairieLearn/PrairieLearn/issues/4690)

**Root cause:** In `apps/prairielearn/elements/pl-drawing/mechanicsObjects.js`, both `byType['pl-vector']` and `byType['pl-double-headed-vector']` anchored the label at `head + (offsetx, offsety)` and created the `LatexText` with fabric's **default `originX:'left', originY:'top'`**. The label's bounding box therefore always grew down-and-to-the-right, so it landed back over the shaft whenever the head was left/up of the tail (`cos(angle) < 0` — the reporter's ~110°–160° range). Right/down-pointing vectors were unaffected, which matches the report ("the first, third and fourth quadrants work just fine").

**The change (before → after):**

```js
// before — label box always grows down-right from the head, so it crosses the
// shaft when the head points left/up:
new mechanicsObjects.LatexText(obj.label, {
  left: obj.left + dx + obj.offsetx,
  top:  obj.top  + dy + obj.offsety,   // default originX:'left', originY:'top'
  ...
});

// after — anchor the bounding-box corner that faces the head and push the offset
// outward along each axis, via a small pure helper (single source of truth):
mechanicsObjects.vectorLabelPosition = function (obj, dx, dy) {
  const sx = dx < 0 ? -1 : 1;
  const sy = dy < 0 ? -1 : 1;
  return {
    left: obj.left + dx + sx * obj.offsetx,
    top:  obj.top  + dy + sy * obj.offsety,
    originX: sx < 0 ? 'right' : 'left',
    originY: sy < 0 ? 'bottom' : 'top',
  };
};
```

**Why this is correct:**
- The label is anchored at the head and must extend *away* from the tail; choosing the box corner that faces the head guarantees the box grows outward, so it can never fall back across the shaft — in any quadrant.
- For right/down-pointing heads (`dx ≥ 0`, `dy ≥ 0`) the result is byte-identical to the old placement (`sx = sy = 1`, origin top-left), so existing/tuned labels do not move. The sign only flips for the directions that were previously broken.
- Verified empirically with rendered canvas measurements: the signed projection of (label centroid − head) onto the vector direction is `< 0` (label over the shaft) for the up/left directions before the fix and `> 0` (label outward) for all directions after — e.g. angle 225 went from `−24.3` to `+27.4`, while angle 45 stayed `+22.8`.

**Regression check (blast radius):**
- **Changed symbol(s):** added `mechanicsObjects.vectorLabelPosition`; called only by `byType['pl-vector'].generate` and `byType['pl-double-headed-vector'].generate` (both the initial placement and the `moving` handler). These two elements share identical label-placement code, so they are fixed together (the class, not just the instance).
- **Unchanged behavior:** right/down-pointing vectors render identically (confirmed: angle 0/45/90 measurements and the existing `demo/drawing/inclinedPlane` `P` label, `offsety="-80"`, render unchanged). The label is display-only and is **not** a graded answer object (`registerAnswerObject` is called with the arrow `obj`, never the label), so grading is untouched.
- **Not touched:** `pl-arc-vector` and `pl-arc-dimensions` use the same `head + offset` expression but already set `originX:'center', originY:'center'` (the label is centered on a radial point, not anchored at a corner), so they do not have this overlap and are intentionally left alone.
- **Red-team (siblings in the same class):** exercised the full circle (0, 30, 45, 90, 110, 135, 150, 160, 180, 210, 225, 270, 315, 330) plus the axis-aligned cases (0/90/180/270) and a zero-width vector; all place the label outward, none re-create the overlap.

**Alternatives considered:**
- Implement upstream #4700's `labelIntersection()` (the general "largest free arc" label placement). That's a larger redesign aimed at multi-line label avoidance; for the single-vector case it solves the same overlap this small, local fix does, so it is out of scope here.
- Flip only the fabric origin and keep the `+offset`. That leaves the small `offsetx/offsety` gap pointing *into* the shaft for up/left vectors; pushing the offset outward too keeps the documented "distance of label from the head" meaning consistent in every direction.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** render any `pl-vector` with `angle` in ~110°–160° (e.g. `angle="225" label="F"`); the label is drawn over the shaft. See the before/after images above.

**Regression test added:** `apps/prairielearn/src/tests/plVectorLabelOffset.test.ts` — loads the shipped `mechanicsObjects.js` and exercises the real `vectorLabelPosition` across the full circle. It asserts the label anchor is outward of the head (projection ≥ 0) and that the origin corner faces the head. Fails on the pre-fix placement (the up/left angles 110°–225° go negative — verified by toggling the helper back to the old body), passes with this change.
Run it: `pnpm test apps/prairielearn/src/tests/plVectorLabelOffset.test.ts`

**Neighbors:** the element's Python tests (`apps/prairielearn/elements/pl-drawing/pl_drawing_test.py`, 14 tests) still pass; `demo/drawing/{drawingGallery,inclinedPlane,liftingMechanism}` render with no console errors and tuned labels unmoved.

**Manual verification:** instructor preview of a `pl-drawing` question with labeled vectors in all four quadrants — every label sits clear of the shaft (before/after above).
