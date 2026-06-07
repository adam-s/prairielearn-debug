### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#13608`](https://github.com/PrairieLearn/PrairieLearn/issues/13608)

**Summary:** The instructor Issues page crashes with a 500 (`ZodError`) for any issue whose assessment was deleted and whose assessment set was removed, so the entire page — every other issue included — becomes unviewable.

**Affected area:** instructor → course (or course instance) → Issues

**Steps to reproduce:**
1. In a course, set an assessment's `set` to a value not declared in `infoCourse.json` (e.g. `"Homework2"`); sync. This creates an *implicit* assessment set.
2. Open the assessment as a student and report an issue (the issue is now tied to that assessment).
3. Delete the assessment. The now-unused implicit set is removed by sync, and the assessment's `assessment_set_id` becomes NULL.
4. Open the course Issues page.

**PrairieLearn URL:** `/pl/course/:id/course_admin/issues` (and `/pl/course_instance/:id/instructor/course_admin/issues`)

**Expected:** The page renders. The issue for the deleted assessment is still listed (shown as an "Unknown assessment", with the now-inaccessible assessment links hidden).

**Actual:** The whole page returns HTTP 500 with:
```
ZodError: [
  { "expected": "string", "code": "invalid_type", "path": [0,"assessment","label"], "message": "Invalid input: expected string, received null" },
  { "expected": "string", "code": "invalid_type", "path": [0,"assessment","color"], "message": "Invalid input: expected string, received null" }
]
```

**Root cause:** In `apps/prairielearn/src/pages/instructorIssues/instructorIssues.sql` (BLOCK `select_issues`) the `assessment` JSONB is built whenever the issue's `assessment_id` FK is non-null. Soft-delete does not clear that FK, but deleting the assessment nulls its `assessment_set_id` (FK `ON DELETE SET NULL`, plus sync removing the now-unused set), so `aset.abbreviation || a.number` (label) and `aset.color` (color) are NULL. The row schema `IssueRowSchema.assessment` in `instructorIssues.html.tsx` declares `label`/`color` as non-nullable `z.string()`, so `queryRows(..., IssueRowSchema)` throws and the route 500s.

**Environment:** reproduced on current upstream `master` (base commit `e21c3f14`) · persona: instructor · empirically reproduced and fixed in a Dockerized PrairieLearn via Playwright + a route-level regression test.

**Proposed fix:** see the linked pull request — tolerate the NULL label/color (make them nullable, add a `deleted` flag in the query), render a neutral "Unknown assessment" badge with the inaccessible assessment links hidden. A draft upstream PR (#14261) also targets this; the PR includes a comparison of the two approaches.
