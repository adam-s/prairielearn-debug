### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#10928`](https://github.com/PrairieLearn/PrairieLearn/issues/10928)

**Summary:** When an assessment's question/zone point values are fractional, the assessment instance's total `points` and `max_points` are summed in floating point and stored without rounding, so a set that should total exactly 10 is stored as `9.999999999999998` and that error cascades into `score_perc` and exports.

**Affected area:** grading — assessment instance points/score computation (`lib/assessment-grading.ts`, `lib/assessment.ts`).

**Steps to reproduce:**
1. Create a Homework assessment with one zone whose question points are `[1.2, 2, 1.6, 1.2, 2, 1.6, 0.4]` (total 10).
2. Have a student answer all questions correctly so the instance is graded.
3. Inspect the stored `assessment_instances.points` / `max_points` (or the score shown in exports/logs).

**PrairieLearn URL (if applicable):** any graded assessment instance with fractional points (student or instructor gradebook).

**Expected:** stored `points` = `10`, `max_points` = `10`, `score_perc` = `100`.

**Actual:** stored `points`/`max_points` = `9.999999999999998`, `score_perc` ≈ `99.99999999999999`.

**Environment:** reproduced on current upstream `master` (base commit `e21c3f14`) in the PrairieLearn debug harness. Backend/grading-math (no UI persona needed). #13023 added `roundPoints()` but applied it only to the rubric settings warning, so this general case still occurs.
