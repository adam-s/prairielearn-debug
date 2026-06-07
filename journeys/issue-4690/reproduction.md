# issue-4690: pl-vector label offset issues in 2nd quadrant

Source: https://github.com/PrairieLearn/PrairieLearn/issues/4690

## Problem

When a `pl-vector`'s `angle` is roughly 110°–160° the text label overlaps / intersects
the vector shaft. The reporter shows two examples (vectors pointing up-and-to-the-left)
where the label sits on top of the arrow. For vectors in the other three quadrants the
label sits clear of the arrow ("the label offsets work just fine").

## Coordinate convention (from docs/pl-drawing/index.md)

- Canvas origin = top-left, **y increases downward**.
- `angle` is measured from the +x axis and is **positive clockwise**.
- So with y-down + clockwise-positive: the head displacement is
  `dx = w·cos(angle)`, `dy = w·sin(angle)` (both in canvas pixels, y-down).
- The reporter's "2nd quadrant" (up-left visually) corresponds to `angle ≈ 110–160`,
  i.e. `cos(angle) < 0` (head is to the LEFT of the tail) and `sin(angle) > 0`
  in the y-down frame is actually toward the bottom — must confirm empirically which
  visual quadrant; what matters is `cos(angle) < 0` (head left of tail).

## Reproduce steps

1. Author a `pl-drawing` with four `pl-vector`s sharing a tail, one per quadrant
   (e.g. angle = 45, 135, 225, 315), each with a `label`.
2. Render the question and screenshot the canvas.
3. The label for the up-left vector (cos(angle) < 0) overlaps the shaft; the other
   three are clear.

## Expected vs actual

- Expected: the label sits just **outside** the arrow head, clear of the shaft, for
  every angle (as it does in Q1/Q3/Q4).
- Actual: for `cos(angle) < 0` (head to the left of the tail) the label box overlaps
  the shaft.

## Root-cause hypothesis

`mechanicsObjects.byType['pl-vector'].generate` (the ring-0 suspect) positions the
label like this:

```js
const angle_rad = (Math.PI * obj.angle) / 180;
const dx = obj.width * Math.cos(angle_rad);
const dy = obj.width * Math.sin(angle_rad);
textObj = new mechanicsObjects.LatexText(obj.label, {
  left: obj.left + dx + obj.offsetx,   // head_x + offsetx
  top:  obj.top  + dy + obj.offsety,   // head_y + offsety
  ...
});
```

`LatexText` uses fabric's default `originX:'left', originY:'top'`, so the label's
**top-left corner** is pinned at `head + (offsetx, offsety)` and the label box always
grows down-and-to-the-right. When the head points left/up (cos(angle) < 0), the box
grows back across the shaft → overlap. The static offset never accounts for the
label's own width/height relative to the vector direction.

The same pattern is what upstream #4700 proposes to redesign wholesale
(`labelIntersection`). The smallest-sufficient fix is to anchor the label's origin to
the side **away** from the head's direction (set `originX`/`originY` per the sign of
`dx`/`dy`), so the label box is pushed outward in every quadrant — no overlap — while
keeping the documented `offsetx`/`offsety` meaning.

## Ring-0 suspect file

`apps/prairielearn/elements/pl-drawing/mechanicsObjects.js` —
`mechanicsObjects.byType['pl-vector'].generate` (label positioning, ~line 2993-3016).
This is **client JS** (fabric.js, runs in browser); confirmed byte-identical at base
e21c3f14 and current upstream master, so the bug is still live and a fix applies clean.

## Layer / control surface

Browser-rendered canvas (fabric.js). Reproduce by rendering the actual question and
screenshotting the `<canvas>`; measure label-vs-shaft overlap from canvas pixels.
A pure-JS slice of the offset arithmetic corroborates the geometry, but the binding
evidence is the rendered canvas (pixel-perfect bar for a geometry bug).
