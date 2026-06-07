### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#14697`](https://github.com/PrairieLearn/PrairieLearn/issues/14697) (closely related: [#14834](https://github.com/PrairieLearn/PrairieLearn/issues/14834))

**Summary:** On instructor assessment routes, a missing/deleted assessment (or denied access) renders the student-facing "Assessment unavailable" access-rules page instead of a standard error.

**Affected area:** instructor → assessment pages (settings, etc.); the `selectAndAuthzAssessment` middleware.

**Steps to reproduce:**
1. As an instructor, open an assessment settings page, delete the assessment, then use the browser back button (or just open an instructor assessment URL whose assessment doesn't exist, e.g. `/pl/course_instance/1/instructor/assessment/99999999/settings`).
2. The page shows the student "Assessment unavailable" card: "This assessment's configuration does not allow you to access it right now… intended behavior based on the current time."

**Expected:** a standard error on instructor routes (404 when the assessment is gone, 403 when access is denied).

**Actual:** the student access-rules page (wrong audience, wrong nav, misleading "based on the current time" wording).

**Environment:** reproduced on `origin/master` (e21c3f143) · instructor · Chromium. A fix with a red→green route test is in the linked PR.
