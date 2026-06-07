# issue-757: Changing points/maxPoints does not immediately update live Homeworks

Source: https://github.com/PrairieLearn/PrairieLearn/issues/757

## Problem
Reported (2018): after a student has an *open* Homework instance, an instructor who
changes a question's `points`/`maxPoints` in course content and re-syncs finds the
live instance keeps the old max — the new max is not picked up.

## Reproduce
1. Sync a course with a Homework assessment; start an instance as a student.
2. Change a question's `maxPoints` (course content) and re-sync (this updates
   `assessment_questions.max_points`).
3. View the live student instance again.
4. Observe whether `assessment_instances.max_points` / displayed max reflects the new value.

## Expected vs Actual
- Expected (issue): live Homework instance max updates after re-sync.
- Actual (issue, 2018): it did not.

## Root-cause hypothesis (and likely-RESOLVED status)
Homework instances store a *snapshot* `assessment_instances.max_points`. The fix path
is `studentAssessmentInstance` GET -> `ensureUpToDate()` -> `updateAssessmentInstance()`,
which recomputes `max_points` live from `assessment_questions` (BLOCK
`update_assessment_instance_max_points` in `lib/assessment.sql`) and regrades.
This runs **only for `type === 'Homework'`** on every instance page GET — exactly the
issue's scenario. So on current master the live update *should* happen.

This is an ALREADY-RESOLVED candidate (Part I): prove non-repro on master, then force
it red by toggling off the resolving call.

Ring-0 suspect file(s):
- `apps/prairielearn/src/pages/studentAssessmentInstance/studentAssessmentInstance.ts` (`ensureUpToDate`, GET handler)
- `apps/prairielearn/src/lib/assessment.ts` (`updateAssessmentInstance`)
- `apps/prairielearn/src/lib/assessment.sql` (BLOCK `update_assessment_instance_max_points`)

## Issue body
```
Sync a homework, start an assessment instance as a student, then change the points/maxPoints for a question and resync. The assessment instance does not immediately pick up the new points/maxPoints.

Reported by @mekersh.
```
