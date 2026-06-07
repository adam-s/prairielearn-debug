### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#5092`](https://github.com/PrairieLearn/PrairieLearn/issues/5092)

**Summary:** When an assessment is switched to group work after students already have individual (non-group) assessment instances open, those pre-existing instances (`assessment_instances.team_id IS NULL`) are mishandled — the student is hard-denied access to their own instance and an instructor viewing it hits a server error.

**Affected area:** student → assessment instance page (`studentAssessmentInstance`), and the assessment-instance authorization shared by both student and staff routes.

**Steps to reproduce:**
1. Create a normal Homework assessment (no `groupWork`) and let a student open it — this creates an individual assessment instance (`team_id` is null).
2. Edit the assessment to `"groupWork": true` and sync. Sync sets `assessments.team_work = true` unconditionally; the existing individual instance keeps `team_id = null`.
3. As the student, open the existing assessment instance → **403 "Access denied"**, with no way to recover.
4. As an instructor, open that same student's assessment instance → **500 "Incorrect rowCount: 0"**.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/assessment_instance/:assessment_instance_id`

**Expected:** A pre-existing individual instance keeps working after the assessment becomes group work — the owner can open it and staff can view it.

**Actual:**
- Student: `403 Access denied` (from `selectAndAuthzAssessmentInstance` — the authz sproc treats a null `team_id` as "not a group member").
- Instructor: `500 Incorrect rowCount: 0` (from `getGroupInfo(null)` at `studentAssessmentInstance.ts` — group info fetched with a null team id).

**Environment:** reproduced on `master` (commit e21c3f14) in the PrairieLearn debug harness · personas: student and instructor · both paths confirmed by a route-level regression test and by direct HTTP.
