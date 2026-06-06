### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#15050`](https://github.com/PrairieLearn/PrairieLearn/issues/15050)

**Summary:** On a Tanstack table (e.g. the instructor Questions table), a column filter that stays active — especially after its column is hidden — has no clearly visible indicator; the only sign is the row count changing and a muted, text-styled circled-x.

**Affected area:** instructor → course admin → Questions (and every shared `TanstackTableCard`: gradebook, manual grading, students, staff).

**Steps to reproduce:**
1. Open the Questions table with questions that populate an initially hidden, filterable column (e.g. *External grading image*).
2. Show that column, apply a filter on it (the rows narrow).
3. Hide the column again (deselect it, or "Reset view").
4. Look at the toolbar: the rows are still filtered, but the only indication is a muted "Showing X of Y" count and a small circled-x in the same colour/size as the text.

**PrairieLearn URL (if applicable):** `/pl/course/:course_id/course_admin/questions` (also the `/pl/course_instance/:id/instructor/course_admin/questions` variant)

**Expected:** a clearly visible indication that a filter is applied (evident styling), and no indicator when nothing is filtered.

**Actual:** the active-filter affordance is rendered in muted `text-muted`/`btn-link` styling, so filtered and unfiltered states are visually almost identical — it's easy to believe you're seeing all rows when a hidden-column filter is silently in effect.

**Environment:** reproduced on `origin/master` (e21c3f143) · persona: instructor · Chromium. Root cause in `packages/ui/src/components/TanstackTable.tsx`. A fix with a red→green regression test is in the linked PR.
