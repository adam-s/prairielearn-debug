# Description

**What this fixes:** in `pl-drawing`, `grid-size="0"` with no explicit `tol` no longer forces pixel-perfect submissions — the default tolerance falls back to a sensible non-zero value.

**Upstream issue:** [`PrairieLearn/PrairieLearn#15006`](https://github.com/PrairieLearn/PrairieLearn/issues/15006)
closes #16

**Root cause:** the default tolerance is `0.5 * grid-size`. With `grid-size=0` that is `0`, so a submission must match the reference exactly. The expression `pl.get_float_attrib(element, "tol", grid_size / 2)` is duplicated on the parent `pl-drawing` element at three sites in `apps/prairielearn/elements/pl-drawing/pl-drawing.py` (render, grade, test).

**The change (before → after):**

```python
# defaults.py — new single source of truth for the default tolerance
def default_tol(grid_size: float) -> float:
    if grid_size:
        return grid_size / 2
    return element_defaults["grid-size"] / 2   # grid disabled -> half the default grid (10px)

# pl-drawing.py — all three parent sites
# before
tol = pl.get_float_attrib(element, "tol", grid_size / 2)        # = 0 when grid_size == 0
# after
tol = pl.get_float_attrib(element, "tol", defaults.default_tol(grid_size))
```

Tolerance hint, before → after (when `grid-size=0`):

```text
before: "The expected tolerance is 1 square grid for position and 10 degrees for angle."   # "square grid" with no grid
after:  "The expected tolerance is 10.0 pixels for position and 10 degrees for angle."
```

**Why this is correct:**
- `tol = 0` is never a useful default for hand-placed answers; it makes a `grid-size=0` question effectively ungradable. Falling back to half the default grid size keeps the same tolerance a default grid would give.
- The default is now decided in one place (`default_tol`) instead of three copies of `grid_size / 2`, removing the duplication that let this bug exist three times over.
- Behavior is unchanged for every non-zero grid size and for any question that sets `tol` explicitly.

**Regression check (blast radius):**
- **Changed symbol(s):** `defaults.default_tol` (new); the three parent-element `tol` defaults in `pl-drawing.py` (render/grade/test). Grading reads `tol` once on the parent and passes it to each element's `grade(ref, st, tol, angtol)`, so this is the single tolerance that governs scoring.
- **Unchanged behavior:** non-zero grid sizes (`grid_size / 2` as before) and explicit `tol`. The per-element error-box sites in `elements.py` read the *sub-element* grid-size (default 20, never the parent's 0), so they never hit this bug and are left untouched.
- **Red-team (siblings in the same class):** a 200 px-off answer with `grid-size=0` still scores 0 (covered by a test) — the fallback tolerance is not so loose that it accepts clearly-wrong answers.

**Alternatives considered:**
- Raise an error when `grid-size=0` and `tol` is unset — rejected: it would break existing `grid-size=0` questions outright; a sensible default keeps them working while removing the footgun.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** a `grid-size="0"` `pl-drawing` with a `<pl-point>` answer and no `tol`; a submission a few pixels off scores 0 (pixel-perfect required).

**Regression tests added:** `apps/prairielearn/elements/pl-drawing/pl_drawing_test.py`
- `test_grade_grid_size_zero_uses_sensible_default_tol` — a 5 px-off point now scores 1. **Fails on base (score 0), passes with this change.**
- `test_grade_grid_size_zero_still_rejects_far_off_answer` — a 200 px-off point still scores 0.
Run: `uv run pytest apps/prairielearn/elements/pl-drawing/pl_drawing_test.py` → base: `1 failed, 15 passed`; with fix: `16 passed`.

**Neighbors:** the existing `pl_drawing_test.py` grading tests still pass.
