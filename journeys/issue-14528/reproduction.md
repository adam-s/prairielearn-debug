# Issue 14528 — Assigning submissions for grading does not tag it as required grading

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/14528 (OPEN, no PR)

## Problem
In the Manual Grading **assessment question** interface (the per-question table view), the
"Tag for grading" dropdown lets an instructor **assign selected submissions to a particular grader**
("Assign to: <grader>"). When the selected submission has **already been graded** (auto or
manually), assigning it to a grader does **not** mark it as requiring manual grading — so it does
not show up in the grading queue / counts and the assigned grader is never prompted to grade it.

The reporter notes the **equivalent action on the single instance-question page does** tag it as
required grading, and believes the assessment-question (bulk) action used to do the same.

## Reproduce
1. Instructor course with a manually-graded assessment question; a student submits and the
   submission is **graded** (so `instance_questions.requires_manual_grading = false`).
2. Open Manual Grading -> the assessment question table.
3. Select the (graded) submission -> "Tag for grading" -> "Assign to: <grader>".
4. Observe the row's grading status and the queue count.

## Expected vs Actual
- Expected: the submission is assigned to the grader **and** marked as requiring manual grading
  (`requires_manual_grading = true`), so it appears in the grading queue and counts — same as the
  instance-question page does.
- Actual: the grader is assigned but `requires_manual_grading` stays `false`; the submission is not
  counted/shown as needing grading.

## Root-cause hypothesis
Server TS (tRPC mutation) -> SQL UPDATE on `instance_questions`. No Python/zygote, no socket.

`setAssignedGraderMutation` in `apps/prairielearn/src/trpc/assessmentQuestion/manual-grading.ts`
calls `updateInstanceQuestions` with `update_requires_manual_grading: false` — it deliberately
leaves `requires_manual_grading` untouched while setting `assigned_grader`. The SQL
(`assessmentQuestion/queries.sql` BLOCK `update_instance_questions`) only writes
`requires_manual_grading` when `$update_requires_manual_grading` is true, so the flag is never set.

The reference path — `instanceQuestion.ts` `reassign_*` action -> `instanceQuestion.sql` BLOCK
`update_assigned_grader` — sets `requires_manual_grading = (actionPrompt !== 'graded')`, i.e. true
when assigning to a real grader. The bulk path diverged.

Ring-0 suspect file(s) for trace injection:
`apps/prairielearn/src/trpc/assessmentQuestion/manual-grading.ts` — `setAssignedGraderMutation`.

## Smallest sufficient layer
PL's own route/integration test (`manualGrading.test.ts`) driving the tRPC client against the warm
DB — this is also the regression test. (The full Playwright journey is also runnable for the
rendered grading-queue screenshot.)

## Reference: existing test (passes by accident)
`apps/prairielearn/src/tests/manualGrading.test.ts` "Assigning grading to staff members" asserts
`requires_manual_grading` is truthy after `setAssignedGrader.mutate` — but only because the instance
question still required grading from the start (never graded before that assign). The graded-first
case the issue describes is not exercised. The regression test grades first, then assigns.

## Issue body
```
### Details

Assume an assessment question that has already been graded (auto or manually). In the Manual Grading interface, the "Tag for grading" has an option to assign a set of selected questions for grading to a particular grader. However, it does not mark the questions as requiring grading (I believe it used to do it in the past, but doesn't anymore). In fact, the equivalent action in the instance question page does indeed tag it as required grading.

Typically if I'm assigning a question to a grader, it's because I'm expecting that grader to grade it, so it should require grading.
```
