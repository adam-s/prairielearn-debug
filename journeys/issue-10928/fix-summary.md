# Fix summary — issue-10928: floating-point error accumulates in point calculations

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/10928
Related (partial) prior fix: https://github.com/PrairieLearn/PrairieLearn/pull/13023 (rubric-only)

## Problem (plain language)
When an assessment's question/zone point values are fractional (e.g. 1.2, 1.6, 0.4),
summing them in IEEE-754 double precision accumulates rounding error. A set that should
total exactly 10 is computed as `9.999999999999998`, and that drifted value is **stored**
as the assessment instance's `points` and `max_points`, then cascades into `score_perc`,
the score logs, and CSV/LTI exports. Students see totals like `9.999999999999998` /
`99.99999999999999` instead of `10` / `100`.

PR #13023 introduced `roundPoints()` (in `apps/prairielearn/src/lib/points.ts`) but applied
it **only** to the rubric "total points" settings warning (`RubricSettings.tsx`). The general
assessment-instance points math was never rounded, so the drift the issue is actually about
still persists.

## Root cause
The assessment-instance total points and total max points are summed in floating point and
stored without rounding:
- `apps/prairielearn/src/lib/assessment-grading.ts` — `totalPoints = pointsByZone.reduce((s,z)=>s+z.points,0)` → stored as `assessment_instances.points` (and drives `score_perc`).
- `apps/prairielearn/src/lib/assessment.ts` — `totalPointsZones = pointsByZone.reduce((s,z)=>s+z.max_points,0)` → stored as `assessment_instances.max_points`.

The per-zone values come from the SQL block `compute_assessment_instance_points_by_zone`
(`assessment-grading.sql`), which sums `iq.points` / `aq.max_points` in `double precision`
ordered by points DESC — itself a drift source for a single zone. Rounding the TS reduce
result once covers **both** the SQL-side and TS-side accumulation, because the reduce result
equals the (possibly SQL-drifted) sum of per-zone values.

## The fix (smallest sufficient, at the aggregation→storage boundary)
Wrap the two reduce results with the existing `roundPoints()` helper (the same function and
approach PR #13023 chose), so the value is rounded once where it crosses into storage:

```ts
// assessment-grading.ts
const totalPoints = roundPoints(pointsByZone.reduce((sum, zone) => sum + zone.points, 0));
// assessment.ts
const totalPointsZones = roundPoints(pointsByZone.reduce((sum, zone) => sum + zone.max_points, 0));
```

`roundPoints(p) = Number.parseFloat(p.toFixed(6))` — snaps `9.999999999999998` to `10`,
`0.49999999999999994` to `0.5`, while preserving any legitimate value with ≤6 decimal places.
No SQL was changed (the `compute_assessment_instance_points_by_zone` query is untouched), so
there is zero query-plan/perf impact — strictly cheaper than the OP's original `::numeric`
suggestion, and aligned with the maintainers' "round at the boundary" consensus.

## Evidence (empirical, real run)
Reproduced end-to-end at the storage boundary with the real production grading path
(`updateAssessmentInstance` + `updateAssessmentInstanceGrade`) over the issue's exact point
set `[1.2, 2, 1.6, 1.2, 2, 1.6, 0.4]`:

- BEFORE (base, fix reverted): stored `assessment_instances.max_points = 9.999999999999998` (expected 10) — test RED.
- AFTER (fix): stored `max_points = 10`, `points = 10`, `score_perc = 100` — test GREEN.

Arithmetic-layer confirmation in the live Postgres:
- SQL `sum(points)` DESC-ordered (as the sproc orders) = `9.999999999999998` (≠ 10).
- TS `reduce` DESC order `[2,2,1.6,1.6,1.2,1.2,0.4]` = `9.999999999999998` (≠ 10).
- nwalters512's case `[0,0.05,0.05,0.05,0.1,0.05,0.05,0.05,0.05,0.05]`: SQL & TS both `0.49999999999999994` (≠ 0.5).

## Regression test
`apps/prairielearn/src/lib/assessment-grading-points.test.ts` (+ `.sql`) — seeds a one-zone
assessment with the issue's exact point values, runs the real grading path, and asserts the
**stored** `points`/`max_points`/`score_perc` with strict equality. RED on base, GREEN with fix.

## Neighbors (all green, single-worker)
points (6), zoneGradingHomework (469), zoneGradingExam (345), bonusPoints (7),
constantQuestionValue (695), homework (3654), manualGrading (150), exam (2609),
assessmentInstancesTrpc (14), instructorAssessmentDownloads (100) — **8049 passed, 0 failed**.
Typecheck: 0 errors in changed files. Prettier: clean.

## Red-team (sibling inputs)
- fractional auto_points (7/3): preserved to 6dp; 3×(7/3) → exactly 7.
- max precision loss from 6dp rounding = 5e-7 points (below any grading threshold; identical to PR #13023's policy).
- bonus points (`Math.min(roundedTotal, max+bonus)`): correct.
- explicit `assessment.max_points` (COALESCE keeps the explicit value): rounded value unused, correct.
- `best_questions` drop-lowest zones: zoneGrading* tests green.
- `score_perc` storage NOT over-rounded (consensus respected) — it becomes exact only because `points`/`max_points` are now clean.

## Relation to #13023
#13023 added `roundPoints()` and applied it to the rubric settings warning only. This change
reuses that same helper at the general assessment-instance points boundary — the remaining
accumulation case the issue is fundamentally about. No overlap in files changed beyond importing
the shared helper.
