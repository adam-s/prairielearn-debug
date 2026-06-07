### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#14528`](https://github.com/PrairieLearn/PrairieLearn/issues/14528)

**Summary:** In Manual Grading, assigning an already-graded submission to a grader (the assessment-question table's "Tag for grading -> Assign to: <grader>" action) does not mark the instance question as requiring manual grading, so the assigned grader never sees it in the grading queue/counts.

**Affected area:** instructor -> assessment -> Manual Grading -> assessment question table -> "Tag for grading" dropdown -> "Assign to: <grader>".

**Steps to reproduce:**
1. In a course instance, have a manually-graded assessment question with a submission that has already been graded (so it no longer requires manual grading).
2. Open Manual Grading for that assessment question (the per-question table).
3. Select the graded submission and choose "Tag for grading" -> "Assign to: <a grader>".
4. Look at the row's "Grading status" and the grading queue counts.

**PrairieLearn URL (if applicable):** /pl/course_instance/:id/instructor/assessment/:aid/manual_grading/assessment_question/:aqid

**Expected:** The submission is assigned to the grader and marked as requiring manual grading ("Requires grading"), so it appears in the queue/counts — the same as the equivalent action on the single instance-question page.

**Actual:** The grader is assigned but the "Grading status" stays "Graded"; the submission is not counted/shown as needing grading.

**Environment:** reproduced on current `master` (base `e21c3f14`) in the PrairieLearn debug harness · persona: instructor · area: manual grading (server tRPC + SQL).
