### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#8805`](https://github.com/PrairieLearn/PrairieLearn/issues/8805)

**Summary:** There is no automated test covering the manual-grading path when an instructor scores an instance question that the student never submitted an answer to (no submission row), even though that path is explicitly supported and was the subject of a past bug.

**Affected area:** instructor → assessment instance → edit question points (`edit_question_points`), which calls `manualGrading.updateInstanceQuestionScore` with a null `submission_id`.

**Background:** Issue #8805 ("Add test for manually grading without submission") was filed to prevent regressions of [`PrairieLearn/PrairieLearn#8801`](https://github.com/PrairieLearn/PrairieLearn/issues/8801). In #8801, `manualGrading.sql`'s `select_submission_for_score_update` does a `LEFT JOIN submissions`, so `submission_id` may be `NULL`; the Zod schema parsing that row rejected the null and threw. The fix (commit `2007eb479`) made `submission_id` nullable in `SubmissionForScoreUpdateSchema`. No test guards that fix.

**Steps to reproduce the coverage gap:**
1. Search `apps/prairielearn/src/tests/manualGrading.test.ts` and `apps/prairielearn/src/lib/manualGrading.test.ts` for a no-submission case — there is none.
2. Note that `apps/prairielearn/src/tests/instructorAssessment.test.ts` exercises `edit_question_points` only on questions that already have a submission.
3. Revert the #8801 fix (`apps/prairielearn/src/lib/manualGrading.types.ts`: `submission_id: IdSchema.nullable()` → `submission_id: IdSchema`) and observe that no existing test turns red.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/assessment_instance/:id` (the `edit_question_points` action)

**Expected:** A regression test seeds an instance question with no submission, has an instructor assign points to it, and asserts the points/score are recorded on the instance question without creating a submission or grading job — and that reverting the #8801 fix makes it fail.

**Actual:** No such test exists; the no-submission manual-grading path is uncovered.

**Environment:** current `master` (commit `e21c3f14`) · persona: instructor (student data editor) · backend/route test (no browser).
