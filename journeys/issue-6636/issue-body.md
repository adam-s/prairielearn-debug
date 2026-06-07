### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#6636`](https://github.com/PrairieLearn/PrairieLearn/issues/6636)

**Summary:** Course staff using "Student view without access restrictions" on a group (team-work) assessment are forced through the student group-join gate instead of being allowed to preview the assessment as a singleton temporary group.

**Affected area:** student assessment page (`studentAssessment`) for a team-work assessment, viewed as course staff.

**Steps to reproduce:**
1. In a course instance, create a `groups` (team-work) Homework assessment. The symptom is starkest when `studentPermissions.canCreateGroup` and `canJoinGroup` are both `false` (instructor pre-assigns groups), but it also blocks staff when self-organization is allowed.
2. As course staff, switch to **Student view without access restrictions** and open that assessment (you are not in a group).
3. Observe the gate.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/assessment/:id`

**Expected:** If staff are already in a group, follow it; otherwise let staff access the assessment as a singleton member of a temporary group, so they can preview/test it.

**Actual:** Staff are shown the student group create/join form, or the dead-end message "This is a group assessment. Please wait for the instructor to assign groups," and cannot reach the assessment.

**Environment:** reproduced on current `master` (base `e21c3f14`) · persona: instructor / course staff · Chromium (Playwright). A real student (plain "Student view") is correctly still required to join a group; this only affects "Student view without access restrictions."
