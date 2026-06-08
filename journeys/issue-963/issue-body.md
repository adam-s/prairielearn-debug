### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#963`](https://github.com/PrairieLearn/PrairieLearn/issues/963)

**Summary:** During course sync, PrairieLearn does not warn an instructor when an assessment's `allowAccess` date range extends outside its course instance's access window. Because students can only reach an assessment while the course instance itself is accessible, an assessment that opens before the course instance opens — or closes after it closes — is almost always a misconfiguration that silently denies the access the instructor thinks they granted.

**Affected area:** course sync validation (`apps/prairielearn/src/sync/course-db.ts`); the resulting warning surfaces on the instructor → course instance → **Assessments** page (the per-row "Sync Warnings" popover).

**Steps to reproduce:**
1. In a course instance whose access window ends on a date (e.g. legacy `allowAccess` ending `2400-05-13`, or a `publishing` end date), add an assessment with an `allowAccess` rule whose `endDate` is *after* the course instance's end (e.g. `2500-01-01`) — or whose `startDate` is *before* the course instance's start.
2. Sync the course.
3. Open the instructor Assessments page for that course instance.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/instance_admin/assessments`

**Expected:** Sync records a warning on the assessment, flagging that its access date range falls outside the course instance's access window (students will be unable to access it outside the course instance dates).

**Actual:** Sync completes with no warning. The assessment shows a clean row even though its declared access dates can never take effect outside the course instance window, so the instructor gets no signal that the configuration is wrong.

**Environment:** reproduced on `origin/master` (PrairieLearn debug harness, exampleCourse) · persona: instructor / Dev User · Chromium.
