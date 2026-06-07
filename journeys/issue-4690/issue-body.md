### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#4690`](https://github.com/PrairieLearn/PrairieLearn/issues/4690)

**Summary:** In a `pl-drawing` question, a `pl-vector` (and `pl-double-headed-vector`) element draws its text label on top of the arrow shaft whenever the vector points up and/or to the left (head left of the tail).

**Affected area:** `pl-drawing` element rendering — the `pl-vector` / `pl-double-headed-vector` text label position (client-side `mechanicsObjects.js`).

**Steps to reproduce:**
1. Author a `pl-drawing` question with a labeled vector pointing up-left, e.g.
   `<pl-vector x1="80" y1="80" width="70" angle="225" label="F"></pl-vector>`
   (the reporter saw it for angles roughly 110°–160°).
2. Render the question (instructor preview or student view).
3. The "F" label is drawn over the arrow shaft instead of beside the head.

**PrairieLearn URL (if applicable):** any `pl-drawing` question preview, e.g. `/pl/course_instance/:id/instructor/question/:qid/preview`

**Expected:** The label sits just outside the arrow head, clear of the shaft, in every direction (as it already does for vectors pointing right/down).

**Actual:** For vectors whose head is left of the tail (`cos(angle) < 0`), the label overlaps the shaft. The reporter noted "if the vector is in the first, third and fourth quadrants, the label offsets work just fine."

**Environment:** reproduced on current `master` (label-placement code is byte-identical from the issue's era through today) · persona: instructor (renders identically for students) · Chromium via Playwright. The bug is in client rendering, not grading — the label is display-only and is not part of the submitted/graded answer.
