### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#12515`](https://github.com/PrairieLearn/PrairieLearn/issues/12515)

**Summary:** In the instructor question preview, collapsing (hiding) the README panel does not persist — loading a new variant or reloading the page re-expands it.

**Affected area:** instructor → question → preview (the README card)

**Steps to reproduce:**
1. As an instructor, open the preview of a question that ships a `README.md` (e.g. exampleCourse `demo/randomPlot`).
2. Click the README card's toggle to hide (collapse) the README body.
3. Click "New variant" (or reload the page).

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/question/:question_id/preview`

**Expected:** Once collapsed, the README stays collapsed across variant/page reloads (per question), until the instructor expands it again.

**Actual:** Every page/variant load renders the README expanded again, discarding the instructor's choice.

**Root cause:** The README card body is server-rendered with `class="show"` and the toggle with `aria-expanded="true"` on every render, and no client code persists/restores the collapse state — the `collapsible-card` behavior only toggled a header border on collapse events. So a collapse never survives a reload.

**Environment:** reproduced on current `master` (base `e21c3f14`) · persona: instructor · Chromium (Playwright).
