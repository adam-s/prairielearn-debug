# Fix summary — #15006: pl-drawing grid-size=0 gives tol=0 unless overridden

## Problem
`pl-drawing`'s default position tolerance is `0.5 * grid-size`. If an author sets
`grid-size="0"` (no grid) without an explicit `tol`, the default silently becomes `0`, so
submissions must be pixel-perfect — an undocumented footgun. The tolerance hint also says
"square grid", which is meaningless when there is no grid.

## Root cause
The default-tol expression `pl.get_float_attrib(element, "tol", grid_size / 2)` collapses to 0
when `grid_size == 0`. It is duplicated on the parent `pl-drawing` element at three sites in
`apps/prairielearn/elements/pl-drawing/pl-drawing.py`: render (L304), grade (L468), test (L632).

## Fix (single source of truth)
- Added `defaults.default_tol(grid_size)`: returns `grid_size / 2` normally, but half the
  **default** grid size (10 px) when `grid_size == 0`. Used at all three parent sites — one
  place now decides the default, instead of three copies of `grid_size / 2`.
- Tolerance hint: when `grid_size == 0`, report the tolerance in **pixels** ("… is 10.0 pixels
  for position …") instead of the meaningless "square grid" phrasing.

Scope note: the per-element error-box sites in `elements.py` read the *sub-element* grid-size
(default 20, never the parent's 0), so they don't exhibit this bug and are intentionally left
untouched.

## Evidence (red → green, PL's own pytest)
`apps/prairielearn/elements/pl-drawing/pl_drawing_test.py` (added):
- `test_grade_grid_size_zero_uses_sensible_default_tol` — grid-size=0, no tol, point 5 px off →
  **base: FAILS (score 0, pixel-perfect required); fix: PASSES (score 1)**.
- `test_grade_grid_size_zero_still_rejects_far_off_answer` — point 200 px off → score 0 on both
  (the fallback tol stays tight enough to reject clearly-wrong answers).
Run: `./scripts/run-pl-tests.sh --issue 15006 apps/prairielearn/elements/pl-drawing/pl_drawing_test.py`
→ base: `1 failed, 15 passed`; fix: `16 passed`.

## Blast radius
Only changes behavior when `grid-size == 0` and `tol` is unset — previously near-ungradable
(pixel-perfect), now a sane 10 px tolerance. All other grid sizes and explicit-`tol` cases are
unchanged (`grid_size / 2` as before). Non-visual grading change; the only user-facing text
change is the corrected tolerance hint for the no-grid case.
