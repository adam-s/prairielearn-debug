# issue-10928: Floating point error accumulates in point calculations

Source: https://github.com/PrairieLearn/PrairieLearn/issues/10928
Partial prior fix (rubric only): https://github.com/PrairieLearn/PrairieLearn/pull/13023

## Problem
When an assessment's question/zone point values are non-integer (e.g. 1.2, 1.6, 0.4),
summing the awarded points and max points accumulates IEEE-754 double-precision error, so
the assessment instance's stored `points` / `max_points` (and the derived `score_perc`)
come out as `9.999999999999998` instead of `10`. PR #13023 added `roundPoints()` but applied
it ONLY to the rubric "total points" settings warning (`RubricSettings.tsx`). The general
assessment-instance points math still drifts.

## Reproduce
1. Assessment with one zone whose questions have points [1.2, 2, 1.6, 1.2, 2, 1.6, 0.4]
   (the issue's exact example, total = 10).
2. A student answers all correctly → grading computes the instance total.
3. The per-zone `sum(points)` (SQL) and cross-zone `reduce(+)` (TS) accumulate float error.
4. The instance's stored `points`/`max_points` = `9.999999999999998`, and this cascades into
   `score_perc` and the score logs / exports.

The raw arithmetic is reproducible in a Postgres REPL and in Node:
- SQL: `SELECT 2.0::float8+2.0::float8+1.6::float8+1.6::float8+1.2::float8+1.2::float8+0.4::float8;` → `9.999999999999998`
- Node: `[2,2,1.6,1.6,1.2,1.2,0.4].reduce((a,b)=>a+b,0)` → `9.999999999999998`

## Expected vs Actual
- Expected: instance `points` = `10`, `max_points` = `10`, `score_perc` = `100`.
- Actual: `points` = `9.999999999999998`, `max_points` = `9.999999999999998`, `score_perc` ≈ `99.99999999999999`.

## Root-cause hypothesis
SQL + TS⇄storage boundary. The total points and max points for an assessment instance are
summed in floating point and then **stored** without rounding:
- SQL: `apps/prairielearn/src/lib/assessment-grading.sql`
  `BLOCK compute_assessment_instance_points_by_zone` — `LEAST(sum(ptsq.points), …)` (L133) and
  `LEAST(sum(ptsq.max_points), …)` (L144) in `double precision`.
- TS: `apps/prairielearn/src/lib/assessment-grading.ts`
  - L62 `const totalPoints = pointsByZone.reduce((sum, zone) => sum + zone.points, 0)` → stored as `points`.
  - and `apps/prairielearn/src/lib/assessment.ts` L191 `pointsByZone.reduce((sum, zone) => sum + zone.max_points, 0)` → stored as `max_points`.

Ring-0 suspect file(s) for trace injection:
`apps/prairielearn/src/lib/assessment-grading.ts` (the single grading choke point that
computes & stores instance total `points`/`score_perc`), with `apps/prairielearn/src/lib/assessment.ts`
(stores `max_points`). The established idiom to fix it is `roundPoints()` from `lib/points.ts`
(introduced by #13023), applied once at this aggregation→storage boundary.
