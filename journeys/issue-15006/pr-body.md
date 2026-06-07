# Description

**What this fixes:** two related `pl-drawing` tolerance problems, both rooted in how the default tolerance is derived.

1. **`grid-size="0"` → `tol=0` (the reported issue).** The default tolerance is `0.5 * grid-size`, which becomes `0` when `grid-size=0`, silently forcing pixel-perfect submissions; the tolerance hint also said "square grid", which is meaningless with no grid.
2. **The drawn error box didn't match how answers are graded (found while investigating #1).** The error box drawn on the correct answer was sized from each *sub-element's own* `grid-size` (default 20 → ±10px), **independent of the parent drawing's actual grading tolerance**. So the box shown to students could misrepresent the real tolerance for *any* grid size, not just `0`.

The error box now matches the grading tolerance (here `grid-size="40"`, which grades at ±20px):

| Before — box ±10px (½ the real tolerance) | After — box ±20px (matches grading) |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-15006/evidence-assets/15006-errorbox-before.png) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-15006/evidence-assets/15006-errorbox-after.png) |
| *The drawn box was always ±10px regardless of how the question grades.* | *The box now spans the actual grading tolerance.* |

Tolerance hint for `grid-size="0"` (the element's rendered output), before → after:

```text
before: "The expected tolerance is 1/2 square grid for position and 10 degrees for angle."   # meaningless: no grid
after:  "The expected tolerance is 10.0 pixels for position and 10 degrees for angle."
```

**Upstream issue:** [`PrairieLearn/PrairieLearn#15006`](https://github.com/PrairieLearn/PrairieLearn/issues/15006)
closes #16

**Root cause:** `pl.get_float_attrib(el, "tol", grid_size / 2)` is used in two disconnected places: the **parent** drawing computes the *grading* tol from its own `grid-size`, while each **sub-element** independently computes its *error-box* tol from its own `grid-size` (defaulting to 20). With `grid-size=0` the grading tol collapses to 0; for any non-default grid the two diverge.

**The change (before → after):**

```python
# defaults.py — one source of truth for the default tolerance
def default_tol(grid_size: float) -> float:
    if grid_size:
        return grid_size / 2
    return element_defaults["grid-size"] / 2     # no grid -> half the default grid (10px), never 0

# pl-drawing.py — grading/render/test use default_tol(grid_size) instead of grid_size / 2,
# and the correct answer's error box inherits the parent's effective tol:
grid_size  = pl.get_integer_attrib(element, "grid-size", defaults.element_defaults["grid-size"])
answer_tol = pl.get_float_attrib(element, "tol", defaults.default_tol(grid_size))
ans, n_id  = render_drawing_items(answer_child, n_id, parent_tol=answer_tol)
# render_drawing_items seeds each answer sub-element's tol from parent_tol when it sets none.
```

**Why this is correct:**
- `tol=0` is never a useful default for hand-placed answers; falling back to half the default grid keeps `grid-size=0` gradable.
- The error box is **display-only** — grading already uses the parent tol via `grade(ref, st, tol, …)`, so **scores are unchanged**; this only makes the *drawn* box match the *graded* region.
- A sub-element that sets its own `tol` still wins (the seed only fills a missing value).

**Regression check (blast radius):**
- **Changed:** `defaults.default_tol` (new); the three parent-element tol defaults in `pl-drawing.py` (render/grade/test); `render_drawing_items` now seeds answer sub-elements' tol from the parent.
- **Unchanged:** grading logic (uses the parent tol as before); non-zero grid sizes with the default tol (`grid_size/2` == `default_tol` there); explicit `tol`; initial (non-answer) objects.
- **Empirical (debug-logged) box vs grading tol:** before → `grid=0` ±10/±0, `grid=40` ±10/±20, `tol=5` ±10/±5 (all **mismatch**); after → ±10/±10, ±20/±20, ±5/±5 (all **match**).

**Alternatives considered:**
- Raise an error when `grid-size=0` without `tol` — rejected: breaks existing `grid-size=0` questions; a sensible default keeps them working.
- Two separate PRs — folded into one because both are the same tolerance-derivation root cause.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Regression tests added** (`apps/prairielearn/elements/pl-drawing/pl_drawing_test.py`):
- `test_grade_grid_size_zero_uses_sensible_default_tol` — a few-px-off answer now grades correct (was pixel-perfect).
- `test_grade_grid_size_zero_still_rejects_far_off_answer` — a far-off answer still scores 0.
- `test_answer_error_box_reflects_parent_grading_tol` — drawn box = grading tol for `grid-size=40`, explicit `tol`, and `grid-size=0`.
These **fail on the base branch and pass with this change**.

**Full suite:** `uv run pytest` → **2241 passed** with the change (no new failures). Python-only change (`apps/prairielearn/elements/pl-drawing/*.py`); no JS/TS modified.
Run a test: `uv run pytest apps/prairielearn/elements/pl-drawing/pl_drawing_test.py`

**Manual verification:** the before/after above are real renders of the correct-answer panel (instructor preview, `grid-size="40"`, `draw-error-box`).
