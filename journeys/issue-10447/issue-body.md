### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#10447`](https://github.com/PrairieLearn/PrairieLearn/issues/10447)

**Summary:** On the instructor grading-job page, two of the three card headers
("Downloads" and "Job Output") are plain `<div>` text rather than semantic
headings, so a screen-reader user cannot navigate to those page regions by
heading. This is one concrete page that the #10483 "Add semantic headings to
pages with multiple cards" sweep missed.

**Affected area:** instructor → grading job page.

**Steps to reproduce:**
1. As an instructor, open a grading-job page: `/pl/course/:id/grading_job/:job_id`
   (or the course-instance variant).
2. Extract the page's heading outline (all `h1`–`h6` in document order).
3. Observe the outline is just `["h1: Grading Job N"]` — the "Downloads" card
   (when present) and the always-present "Job Output" card have no heading element.

**PrairieLearn URL (if applicable):** `/pl/course/:course_id/grading_job/:job_id`
and `/pl/course_instance/:course_instance_id/instructor/grading_job/:job_id`

**Expected:** Following the standard set by #10483 (e.g. the
instructor assessment-instance page), the outline should be `h1` (page title)
then one `h2` per card header → `[h1, h2, h2]`: exactly one `h1`, no skipped levels.

**Actual:** The outline is `[h1]`; "Downloads" and "Job Output" are non-heading
`<div class="card-header">` elements.

**Environment:** reproduced on current `master` · persona: instructor · server-rendered page.
