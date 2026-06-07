# Description

**What this fixes:** assessment instance total `points` and `max_points` are summed in floating point and stored unrounded, so fractional point sets that should total a round number (e.g. `[1.2, 2, 1.6, 1.2, 2, 1.6, 0.4]` → 10) are stored as `9.999999999999998` and that error cascades into `score_perc`, score logs, and CSV/LTI exports.

**Upstream issue:** [`PrairieLearn/PrairieLearn#10928`](https://github.com/PrairieLearn/PrairieLearn/issues/10928)
closes #FORK_ISSUE_N

**Root cause:** the assessment-instance totals are accumulated with floating-point `+` and persisted without rounding:
- `apps/prairielearn/src/lib/assessment-grading.ts` — `totalPoints = pointsByZone.reduce((s, z) => s + z.points, 0)` → stored as `assessment_instances.points`, drives `score_perc`.
- `apps/prairielearn/src/lib/assessment.ts` — `totalPointsZones = pointsByZone.reduce((s, z) => s + z.max_points, 0)` → stored as `assessment_instances.max_points`.

The per-zone values themselves come from `compute_assessment_instance_points_by_zone` (`assessment-grading.sql`), which sums in `double precision` ordered by points DESC — so a single zone already drifts. Rounding the reduce result once catches both the SQL-side and TS-side accumulation.

**The change (before → after):**

```ts
// assessment-grading.ts
- const totalPoints = pointsByZone.reduce((sum, zone) => sum + zone.points, 0);
+ const totalPoints = roundPoints(pointsByZone.reduce((sum, zone) => sum + zone.points, 0));

// assessment.ts
- const totalPointsZones = pointsByZone.reduce((sum, zone) => sum + zone.max_points, 0);
+ const totalPointsZones = roundPoints(pointsByZone.reduce((sum, zone) => sum + zone.max_points, 0));
```

`roundPoints` is the existing helper from `lib/points.ts` (`Number.parseFloat(p.toFixed(6))`) introduced in #13023; this applies it at the general points→storage boundary.

**Why this is correct:**
- It rounds **once**, at the single point where the aggregated total crosses into the database, snapping float noise (`9.999999999999998` → `10`, `0.49999999999999994` → `0.5`) while preserving any legitimate value with ≤6 decimal places — point values are author-specified and never carry meaningful precision beyond that.
- It reuses the maintainers' chosen approach and helper (#13023, and the strategy in [#10928 (comment)](https://github.com/PrairieLearn/PrairieLearn/issues/10928#issuecomment-2815809010)) rather than inventing a new rounding policy, and it leaves `score_perc` stored at full precision (consistent with the "round on display" consensus) — `score_perc` comes out exact here only because `points`/`max_points` are now clean.

**Regression check (blast radius):**
- **Changed symbol(s):** `totalPoints` in `updateAssessmentInstanceGrade` and `totalPointsZones` in `updateAssessmentInstance`. The grading choke point `updateAssessmentInstanceGrade` is called by `models/grading-job.ts`, `lib/regrading.ts`, `lib/manualGrading.ts`, `lib/assessment.ts`, and `ee/lib/ai-grading/ai-grading-util.ts`; `updateAssessmentInstance` is called by `makeAssessmentInstance` and the assessment-update path. All consume the same stored totals, so all benefit identically; none read an intermediate unrounded value (the per-zone result is consumed only by these two reduces plus `iq_ids`).
- **Unchanged behavior:** bonus points (`Math.min(roundedTotal, max + bonus)`), explicit `assessment.max_points` (the `COALESCE` in `update_assessment_instance_max_points` keeps the explicit value, so the rounded total is unused there), and `best_questions` drop-lowest zones — covered by `zoneGradingHomework`/`zoneGradingExam`/`bonusPoints`/`constantQuestionValue` (all green).
- **Not touched:** the `compute_assessment_instance_points_by_zone` SQL and any display-side `formatPoints` — out of scope; display already rounds to 2 dp, and not changing SQL means **no query-plan/perf impact**.
- **Red-team (siblings in the same class):** fractional `auto_points` `7/3` is preserved to 6 dp and `3 × (7/3)` rounds to exactly `7`; worst-case rounding delta is `5e-7` points (far below any grading threshold, identical to #13023's policy); `score_perc` storage is not over-rounded.

**Alternatives considered:**
- Casting the SQL `sum(...)` to `::numeric` (the issue's original suggestion) — fixes the SQL side only, adds per-row numeric arithmetic, and misses the TS cross-zone `reduce`. Rounding once in TS covers both with no SQL/perf change.
- Rounding on display only — does not fix the **stored** value, so exports, LTI, and score logs keep the drift.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by the fork owner.

# Testing

**Reproduction (before the fix):** seed an assessment instance with question points `[1.2, 2, 1.6, 1.2, 2, 1.6, 0.4]`, run the grading path, and observe stored `max_points = 9.999999999999998` (expected `10`).

**Regression test added:** `apps/prairielearn/src/lib/assessment-grading-points.test.ts` (+ `.sql`) — seeds a one-zone instance with the issue's exact point values, runs the real `updateAssessmentInstance` + `updateAssessmentInstanceGrade`, and asserts the stored `points`/`max_points`/`score_perc` with strict equality. **Fails on base** (`max_points drifted: 9.999999999999998: expected ... to equal 10`), **passes with this change** (`10` / `10` / `100`).

**Neighbors:** `points`, `zoneGradingHomework`, `zoneGradingExam`, `bonusPoints`, `constantQuestionValue`, `homework`, `manualGrading`, `exam`, `assessmentInstancesTrpc`, `instructorAssessmentDownloads` — all pass (8049 tests).

**Manual verification:** grade any assessment instance whose fractional question points sum to a round number; the stored total and percentage are exact instead of `…999998` / `…99999`.
