# issue-958: assessment accessRules with no credit should not set NULL points to zero

Source (upstream): https://github.com/PrairieLearn/PrairieLearn/issues/958
Type: Enhancement · Label: `feature: access control`

## Spec (from the issue)
> If an access rule has no credit, then when doing a question we should just not change
> points/score at all. This will leave it at NULL for students who never attempted that
> quiz. CS 411 was using this to tell whether students attempted a quiz during the
> for-credit phase.

So: when the **effective credit of an access rule is 0** ("no credit"), a student working a
question must **not modify** the assessment instance's `points` / `score_perc`. The recorded
score must be left exactly as it was (NULL/absent for a never-for-credit attempter, or the
prior for-credit score for someone who already attempted). This lets CS 411 distinguish
"never attempted for credit" (NULL) from "attempted" (a real score).

## Where credit means "no credit"
`check_assessment_access.sql` resolves the authorized access rule with the highest credit; if
the only authorized rule has no active credit, it returns `credit = 0`. An access rule can be
`active: true, credit: 0` (submittable, no credit) — `active` defaults to `true`,
`credit` is optional. That is exactly the issue's scenario: the student CAN submit, but the
attempt earns no credit.

The credit on each submission comes from `res.locals.authz_result.credit`
(`lib/question-submission.ts:44`) and is stored on `submissions.credit`.

## Root-cause / site (ring-0)
`apps/prairielearn/src/lib/assessment-grading.ts` → `updateAssessmentInstanceGrade()`.

Today, regardless of credit, it always writes `points` and `score_perc` to
`assessment_instances` (`update_assessment_instance_grade` block in `assessment-grading.sql`).
With `credit = 0`:
- `points = Math.min(totalPoints, max_points + max_bonus_points)` — **NOT** credit-limited, so
  the raw earned points get written.
- `score_perc = Math.min(score_perc, credit) = 0`, then floored by the no-decrease clause to
  any prior value.

Net effect: a no-credit attempt **overwrites** the instance's `points` (NULL/absent → a real
number; or a prior for-credit `points` → a recomputed one). That is the NULL→0/overwrite the
issue asks us to stop.

This is not a regression — it has behaved this way since the original `assessment_instances_grade`
sproc (verified via `git show a628a0b07^:.../sprocs/assessment_instances_grade.sql`); the issue
is a never-implemented enhancement. The TS conversion (#13152) preserved the old behavior.

## Caller blast-radius (why the fix localizes cleanly to the one function)
`updateAssessmentInstanceGrade` callers and the credit they pass:
- `models/grading-job.ts` real-time grade (insertGradingJob) — credit **from submission** → TARGET.
- `models/grading-job.ts` external-grader result (updateGradingJobAfterGrading) — credit **from submission** → TARGET.
- `lib/assessment.ts` updateAssessmentInstance — credit `null` → last submission's credit (consistent).
- `lib/regrading.ts` — credit `null` → last submission's credit (consistent: a regrade of a
  no-credit attempt must not zero the recorded score either).
- `lib/manualGrading.ts` — passes **credit: 100** → never skipped (instructor manual grade always applies).
- `ee/.../ai-grading-util.ts` (delete AI grades) — passes **credit: 100** → never skipped.

So skipping the write when the **effective credit is 0** changes only the automatic
"doing a question" paths the issue names; explicit instructor actions pass credit=100 and are
untouched.

## Expected vs Actual
- Expected: under a `credit: 0` access rule, working a question leaves `assessment_instances.points`
  and `.score_perc` unchanged (NULL/absent stays NULL/absent).
- Actual: `points`/`score_perc` get written (points set to the raw earned points), erasing the
  "never attempted for credit" signal.

## Plan
1. **Acceptance test (in-container vitest, the real HTTP flow):** new testCourse homework with a
   `credit: 100` window and an `active: true, credit: 0` window. Student does NOT attempt during
   the credit window (no instance → points NULL). Student then submits a correct answer during the
   no-credit window. Assert `points` stays NULL (RED on base: today it becomes a number). Plus a
   credit-bearing control: a normal submission still scores. RED on base → GREEN with fix.
2. **Fix (smallest):** in `updateAssessmentInstanceGrade`, when the effective `credit === 0`,
   do not write points/score_perc — return existing values with `updated: false`.
3. Capped full vitest suite; no failures absent on base.
4. DB before/after evidence (points NULL→stays NULL vs NULL→number). Pure internal scoring, no
   rendered surface in the core path → DB/trace is the evidence (gradebook simply shows the
   absence of a row, which the fix preserves).

Smallest layer: the bug is entirely in one server function; an in-container integration test on
the real grade-submission HTTP path exhibits it directly. No browser needed.
