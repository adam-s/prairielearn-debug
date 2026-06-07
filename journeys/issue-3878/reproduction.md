# issue-3878: non-real-time-grading should look for last valid submission

Source: https://github.com/PrairieLearn/PrairieLearn/issues/3878

## Problem
When an assessment has `allowRealTimeGrading: false`, questions are only graded at
close/finish time. At that point PrairieLearn grades **only the single most-recent
submission** of each variant. If that last submission is invalid (failed parsing,
`gradable = false`) or broken, the grader bails and the question receives **no grade
(0 points)** — even when the student had previously saved a perfectly valid answer.
This is exactly what happens when the time limit expires while the student has an
unsaved/garbage value in the box (or saves a malformed answer last).

## Reproduce
1. Start exam8-disableRealTimeGrading (`allowRealTimeGrading: false`).
2. On `addNumbers` (a `pl-number-input` question): SAVE the correct numeric answer
   (a valid, gradable submission).
3. SAVE again with a non-numeric value (e.g. `"abc"`) — this produces an
   `invalid` submission (`gradable = false`), which is now the most-recent submission.
4. Finish the assessment (closes + grades).

## Expected vs Actual
- Expected: the question is graded against the last **valid** submission → full points.
- Actual: the question is graded against the last (invalid) submission, the grader
  returns null, and the question stays ungraded → **0 points**.

## Root-cause hypothesis
TS grading layer (not SQL/Python). `selectSubmissionForGrading` in
`apps/prairielearn/src/lib/grading.ts` queries `select_last_submission_of_variant`
(ORDER BY date DESC LIMIT 1) and, if that single row is broken/non-gradable/already
graded, returns null. There is no fallback to an earlier valid submission. When
real-time grading is disabled, grading is deferred to close, so the "last valid
submission" is the one that should be graded.

Ring-0 suspect file(s): `apps/prairielearn/src/lib/grading.ts`
(`selectSubmissionForGrading`) and `apps/prairielearn/src/lib/grading.sql`
(`select_last_submission_of_variant`).

## Issue body
```
Upon grading when "allowRealTimeGrading": false, if a student's last question submission is invalid, then the grader should check for a previous valid submission.

This occurs when time expires on an unsaved question.
```
