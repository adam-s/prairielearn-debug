# Fix summary — issue-3878: non-real-time-grading should look for last valid submission

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/3878

## Root cause (one sentence)
When `allowRealTimeGrading: false`, grading is deferred to assessment close, but the
grader only ever looked at the single most-recent submission of each variant — so if
that last submission was invalid (non-gradable, e.g. the timer expired with a
malformed answer in the box), the question received **0 points** even when the
student had a previously-saved valid answer.

## Two-part mechanism (both load-bearing)
The deferred grade path calls `gradeVariant` -> `selectSubmissionForGrading`, then
`updateGradingJobAfterGrading`. Two guards conspired to drop the valid answer:

1. **Submission selection** (`selectSubmissionForGrading`, `apps/prairielearn/src/lib/grading.ts`):
   queried `select_last_submission_of_variant` (ORDER BY date DESC LIMIT 1); if that
   single row was non-gradable/broken it returned `null` -> nothing graded.
2. **Race guard** (`select_variant_for_grading_job_update`, `apps/prairielearn/src/models/grading-job.sql`):
   even if you grade an *older* valid submission, `has_newer_submission` was true
   (the invalid submission is newer) so `updateGradingJobAfterGrading` bailed before
   updating the instance-question points.

A trace confirmed (1) in isolation: with only the selection fix, the valid
submission (id=1, gradable=true) was correctly selected, yet points stayed 0 —
pinpointing (2) as the second, downstream blocker.

## The fix (before -> after)
**`apps/prairielearn/src/lib/grading.ts`** — when real-time grading is disabled,
select the last *valid* submission instead of the last submission:
```ts
const submission = await sqldb.queryOptionalRow(
  variantData.allow_real_time_grading === false
    ? sql.select_last_gradable_submission_of_variant   // NEW
    : sql.select_last_submission_of_variant,
  { variant_id },
  SubmissionSchema,
);
```
**`apps/prairielearn/src/lib/grading.sql`** — new block selecting the most recent
`gradable IS TRUE AND broken IS NOT TRUE` submission.

**`apps/prairielearn/src/models/grading-job.sql`** — `has_newer_submission` now only
counts newer submissions that can *themselves* be graded:
```sql
AND snew.gradable IS TRUE
AND snew.broken IS NOT TRUE
```
A non-gradable/broken submission never produces a grade, so it must not shadow the
last valid one. This preserves the original race protection for two real (gradable)
submissions, which still grade in order.

## Why correct / blast radius
- The selection change is gated on `allow_real_time_grading === false`. The
  real-time-enabled path is untouched (still grades exactly the requested
  submission, still refuses an invalid one). The `check_submission_id`-passing
  callers (`saveAndGradeSubmission`, `question-testing`) are real-time paths and
  never hit the new branch.
- The `has_newer_submission` change only *narrows* what counts as "newer" (excludes
  submissions that can never be graded), so it cannot newly suppress a real grade;
  two gradable submissions still shadow correctly (verified: exam.test.ts
  `grade-stored-fail` cases, 2609 assertions, all pass).
- No rendered surface / user-facing string changed — the only effect is a correct
  score instead of 0; proven against the DB.

## Empirical before/after (run, not reasoned)
Regression test `apps/prairielearn/src/tests/realTimeGradingLastValid.test.ts`:
- BASE (fix stashed): final assertion `expected +0 to equal 100` -> **RED**
  (score_perc=0, points=0).
- WITH FIX: **GREEN**, 5/5 (score_perc=100, points=19).

## Neighbor tests (triaged)
| Test | Result | Notes |
|---|---|---|
| realTimeGradingDisabled.test.ts | 9/9 PASS | |
| exam.test.ts | 2609/2609 PASS | includes `grade-stored-fail` race cases |
| zoneGradingExam.test.ts | 345/345 PASS | |
| gradeRate.test.ts | 6/6 PASS | |
| gradingMethods.test.ts | 68/72 (4 fail) | **pre-existing**: same 4 "External" tests fail identically on the pre-fix baseline (no external grader / Docker socket in harness). Not a regression. |

## Red-team siblings (outcomes)
- Real-time grading **enabled**, last submission invalid, student grades it: branch
  not taken; behavior unchanged (refuses invalid). HELD.
- Only invalid submissions exist (no valid one): `select_last_gradable...` returns
  null -> question stays ungraded/0, which is correct. HELD.
- Two valid submissions (older + newer): newer still shadows older via
  `has_newer_submission` (both gradable). HELD (exam.test.ts proves it).
