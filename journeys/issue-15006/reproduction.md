# issue-15006: pl-drawing grid-size=0 gives tol=0 unless overridden

Source: https://github.com/PrairieLearn/PrairieLearn/issues/15006

## Problem
In `pl-drawing`, the default position tolerance is `0.5 * grid-size`. If an author sets
`grid-size="0"` (no grid) without an explicit `tol`, the default becomes `0`, so submissions
must be **pixel-perfect** — a non-obvious footgun that isn't documented. (Related: the
tolerance hint says "square grid", which is meaningless when there is no grid.)

## Reproduce (smallest layer: Python unit test of grade())
1. A `pl-drawing` with `grid-size="0"`, a `pl-drawing-answer` containing `<pl-point x1=100 y1=100>`, and no `tol`.
2. Student submits the point a few pixels off (e.g. 105,105).
3. `pl_drawing.grade()` scores it **0** because `tol = grid_size/2 = 0` (must be exactly 100,100).

## Expected vs Actual
- Expected: omitting `tol` with `grid-size=0` yields a sensible non-zero tolerance, so a few-pixel-off answer is correct.
- Actual: `tol=0` → only a pixel-perfect (100.0,100.0) answer is accepted.

## Root-cause hypothesis
Python element logic. The default-tol expression `pl.get_float_attrib(element, "tol", grid_size / 2)`
collapses to 0 when `grid_size == 0`. It appears on the parent `pl-drawing` element in three
places in `apps/prairielearn/elements/pl-drawing/pl-drawing.py`: render (L304), grade (L468),
and test (L632). The tolerance-hint wording (L333+) also assumes a grid exists.

Ring-0 suspect file: `apps/prairielearn/elements/pl-drawing/pl-drawing.py` (+ `defaults.py` for the shared default).

## Fix (single source of truth)
Add `defaults.default_tol(grid_size)` → `grid_size/2` normally, but half the **default** grid
size (10) when `grid_size == 0`; use it at all three parent sites. Fix the hint to report pixels
(not "square grid") when `grid-size=0`.

## Layer / evidence
Non-visual grading/logic bug → pytest red→green is the proof (no screenshots needed). The
secondary hint-wording change is text in the tolerance panel; covered by the wording fix.
