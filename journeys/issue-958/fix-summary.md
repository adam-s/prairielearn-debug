# Fix summary — issue #958: no-credit access rules must not set points

## Spec
Upstream #958 (enhancement, `feature: access control`): if an access rule grants
**no credit** (credit = 0), then working a question should **not change the recorded
points/score at all** — leaving it absent (NULL) for students who never attempted for
credit. CS 411 used this to tell whether students attempted a quiz during the
for-credit phase.

## Root cause (single site)
`apps/prairielearn/src/lib/assessment-grading.ts` → `updateAssessmentInstanceGrade()`.

Regardless of credit, the function always wrote `points` and `score_perc` to
`assessment_instances`. With credit = 0:
- `points = min(totalPoints, max_points + max_bonus_points)` is **not** credit-limited,
  so the raw earned points were written.
- `score_perc = min(score_perc, credit) = 0`, then floored by the no-decrease clause.

Net: a no-credit attempt recorded the uncredited earned points — creating a score for a
student who never attempted *for credit*, and even inflating an existing for-credit score
when a student practiced later in a no-credit window. (`score_perc` itself was already
protected from increasing by the pre-existing no-decrease floor; the defect was entirely
in `points`.)

This is long-standing behavior — the original `assessment_instances_grade` sproc behaved
identically (verified at `a628a0b07^`), and the TS conversion (#13152) preserved it. The
issue is a never-implemented enhancement, not a regression.

## The fix (smallest sufficient)
After the effective credit is resolved, short-circuit when it is 0: return the existing
values with `updated: false`, writing nothing.

```ts
// after credit is resolved from the arg or the last submission:
if (credit === 0) {
  return {
    updated: false,
    points: assessmentInstance.points ?? 0,
    score_perc: assessmentInstance.score_perc ?? 0,
  };
}
```

## Why it's correct / blast radius
`credit` is the single value that already governs scoring in this function. Callers:
- real-time grade (`models/grading-job.ts` insertGradingJob) and external-grader result
  (updateGradingJobAfterGrading) — credit comes from the submission → the targeted
  "doing a question" paths; skipped when 0. ✓
- `lib/assessment.ts` updateAssessmentInstance and `lib/regrading.ts` — credit `null` →
  the last submission's credit; consistently skipped if that was 0 (a regrade of
  no-credit work must not zero the record either). ✓
- `lib/manualGrading.ts` and `ee/.../ai-grading-util.ts` — pass **credit: 100**
  explicitly, so they are never skipped (instructor actions always apply). ✓

`updated: false` is what callers already use to gate the LTI score push, so no spurious
LTI updates occur when nothing changed.

## Evidence (all in-container, port 3011)
RED→GREEN acceptance test `apps/prairielearn/src/tests/noCreditPoints.test.ts` (real
enrolled student, testCourse `hw9-noCreditPoints`: 2020 credit:100 + 2021+ active:true,
credit:0):

| scenario | BASE points | FIXED points | expected |
|---|---|---|---|
| credit-bearing (control), 100% | 10 (sc 100) | 10 (sc 100) | scores normally |
| no-credit-only, 100% | 10 (sc 0) | 0 (sc 0) | leave points unchanged |
| for-credit 50% then no-credit 100% | 10 (sc 50) | 5 (sc 50) | don't overwrite the for-credit score |

- BASE run RED (points 10 / 10); FIXED run GREEN (3/3).
- Live UI confirmation (genuine student `nocredit-student@example.com` through the
  browser): BASE `assessment_instances.points = 10`, FIXED `= 0`.
- Neighbors green in isolation: activeAccessRestriction (47), homework (3654), exam
  (2609), manualGrading (150), assessmentInstancesTrpc (14), afterCompleteVisibility (10),
  bonusPoints (7), constantQuestionValue (695).
- Full vitest suite: only env-baseline failures (gradingMethods External/docker.sock —
  4 failed identically on base AND fixed; homework 10 under parallel load but 3654/3654 in
  isolation). No failure absent on base.

No SQL changed → no query-plan impact. No headline rendered surface changes (Score% reads
0% in both states due to the existing floor); the change is the internal `points` value
shown in the instances detail / CSV. DB before/after is the evidence.
