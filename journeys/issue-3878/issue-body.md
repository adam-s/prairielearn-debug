### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#3878`](https://github.com/PrairieLearn/PrairieLearn/issues/3878)

**Summary:** On an assessment with `allowRealTimeGrading: false`, if a student's most-recent submission to a question is invalid (non-gradable), the close-time grader awards 0 points instead of grading their last *valid* submission.

**Affected area:** Assessment close / deferred grading (non-real-time grading) — `lib/grading.ts` `selectSubmissionForGrading` + `models/grading-job.ts` grade update.

**Steps to reproduce:**
1. Use an Exam assessment with `"allowRealTimeGrading": false` (e.g. `exam8-disableRealTimeGrading` in `testCourse`).
2. On a question (e.g. `partialCredit1`), SAVE a valid answer (`s = 100`).
3. SAVE again with an invalid value (`s = "not-a-number"`) — this is now the most-recent submission and is non-gradable. (In practice this is what happens when the time limit expires with a malformed answer in the box.)
4. Finish/close the assessment.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/assessment/:id` → start → instance question → finish

**Expected:** The question is graded against the last valid submission → full credit (100%, 19/19 points).

**Actual:** The question receives 0 points — the grader looked only at the last (invalid) submission and bailed.

**Environment:** reproduced on `master` (base commit `e21c3f14`) · persona: student · backend/grading logic (no UI).
