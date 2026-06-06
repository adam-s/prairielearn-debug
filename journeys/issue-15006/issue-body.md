### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#15006`](https://github.com/PrairieLearn/PrairieLearn/issues/15006)

**Summary:** In `pl-drawing`, setting `grid-size="0"` without an explicit `tol` makes the default tolerance `0.5 * grid-size = 0`, so submissions must be pixel-perfect — a non-obvious, undocumented footgun.

**Affected area:** instructor question authoring → `pl-drawing` element grading; also the student-facing tolerance hint.

**Steps to reproduce:**
1. Author a `pl-drawing` with `grid-size="0"` and a `pl-drawing-answer` containing a `<pl-point>`, with no `tol` set.
2. As a student, place the point a few pixels away from the correct location.
3. The submission is graded incorrect — only a pixel-perfect placement is accepted.

**Expected:** omitting `tol` with `grid-size=0` should give a sensible non-zero tolerance, so a near-correct answer is accepted.

**Actual:** the default `tol` is `0.5 * 0 = 0`, forcing pixel-perfect answers. (Related: the tolerance hint references the "square grid", which is undefined when `grid-size=0`.)

**Environment:** reproduced on `origin/master` (e21c3f143). Root cause in `apps/prairielearn/elements/pl-drawing/pl-drawing.py` (default `tol = grid_size / 2`). A fix with red→green unit tests is in the linked PR.
