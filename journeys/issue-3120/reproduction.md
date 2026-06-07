# issue-3120: There should be no penalty for re-submitting a wrong answer

Source: https://github.com/PrairieLearn/PrairieLearn/issues/3120 (OPEN, no merged fix)

## Problem
On an Exam, every graded submission advances the instance question's `number_attempts`,
which consumes an entry in `points_list` (the worth of remaining attempts). Submitting an
answer **identical** to the most recent graded submission therefore uses up a try and lowers
the value of the remaining attempts — for no benefit. The reporter asks that an already-graded
re-submission be treated as "invalid, not gradable", just like a blank answer.

## Reproduce
1. Start an Exam with a multi-attempt question (e.g. `partialCredit3`, autoPoints `[13,13,8,0.5,0.1]`).
2. Save & Grade a wrong answer (`s=0`). `number_attempts` → 1, `points_list` → `[13,8,0.5,0.1]`.
3. Save & Grade the **same** wrong answer again (`s=0`).

## Expected vs Actual
- Expected: the identical re-submission is rejected as not gradable; `number_attempts` stays 1,
  `points_list` unchanged (`[13,8,0.5,0.1]`). The student keeps their 13-point attempt.
- Actual: `number_attempts` → 2, `points_list` → `[8,0.5,0.1]`. The next correct answer is now
  worth 8 instead of 13. (Empirically confirmed RED:
  `expected 2 to equal 1`, see `/tmp/prairielearn-debug/issue-3120/logs/repro-base-RED.log`.)

## Root-cause hypothesis
TS server, submission-save layer. PL already rejects blank/unparseable answers by setting
`gradable=false` (status `'invalid'`) so they don't consume an attempt — but it never compares
a new submission to the previous one, so an identical re-submission is treated as a fresh,
gradable attempt and consumes a try.

Ring-0 suspect file: `apps/prairielearn/src/lib/grading.ts` — `saveSubmission()` /
`insertSubmission()` (where `gradable` and status `'saved'|'invalid'` are decided), with the
attempt cost ultimately applied in `apps/prairielearn/src/lib/question-points.ts`
(`number_attempts = number_attempts + 1` in `question-points.sql`).

## Issue body
```
Currently, if you choose a wrong answer on a multiple choice question and then accidentally hit "Save & Grade" _twice_, it counts as two wrong answers (using up tries / decreasing available points). I think it would be better if submitting an answer that has already been marked wrong gave some kind of "invalid, not gradable" error, just like submitting a blank answer.
```
