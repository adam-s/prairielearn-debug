### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#2334`](https://github.com/PrairieLearn/PrairieLearn/issues/2334)

**Summary:** On an assessment's instructor Access tab, the access-rules table does not display the `showClosedAssessment` access-rule setting (nor the related `showClosedAssessmentScore`), so staff can't tell from the UI that the setting is configured.

**Affected area:** instructor → assessment → Access (the access-rules table)

**Steps to reproduce:**
1. In a course, give an assessment an `allowAccess` rule with `"showClosedAssessment": false` (and/or `"showClosedAssessmentScore": false`). testCourse's `exam11-activeAccessRestriction` and exampleCourse's `exam/activeAccessRestriction` already do this.
2. As an instructor, open the assessment's **Access** tab.
3. Look at the access-rules table.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/assessment/:id/access`

**Expected:** A column shows each rule's closed-assessment visibility (like the existing `Active` column), so staff can see the setting without opening `infoAssessment.json`.

**Actual:** No such column. The columns end at PrairieTest; the flag is invisible in the UI even though the page already loads it (the query selects the whole access-rule row).

**Environment:** reproduced on current `master` (base `e21c3f14`) · persona: instructor · server-rendered page (legacy access-control UI; the bug is in the default render path, not the `enhanced-access-control` React UI).
