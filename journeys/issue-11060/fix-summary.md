# Fix summary — issue #11060: Deleted student instances still count towards statistics

## Root cause
Assessment statistics are recomputed only when a "needs update" gate fires:

```sql
EXISTS (SELECT 1 FROM assessment_instances ai
        WHERE ai.assessment_id = a.id
          AND ai.modified_at > a.statistics_last_updated_at - interval '1 minute')
```

Assessment instances are **hard-deleted**, so a deletion removes the only rows the
gate inspects. The gate therefore can never detect a deletion, and the stored
`score_stat_*` columns stay frozen at their pre-deletion values. This affects full
deletion (zero remaining) and realistic partial deletion alike.

## Fix
`apps/prairielearn/src/lib/assessment.ts`

- Add a `force` option to `updateAssessmentStatistics(assessment_id, { force })`
  that bypasses the modified-time gate and recomputes unconditionally.
- Call it with `{ force: true }` at the end of both deletion paths
  (`deleteAssessmentInstance`, `deleteAllAssessmentInstancesForAssessment`).

Deletion is the trigger the gate cannot see, so deletion explicitly drives the
recompute. The existing `BLOCK update_assessment_statistics` already computes the
correct result over the remaining instances (including zero → number=0), so no
SQL change is needed. The normal page-load / CSV refresh paths stay gate-checked
(`force` defaults to `false`).

before → after (core change):

```ts
// before
export async function updateAssessmentStatistics(assessment_id: string) {
  ... if (!needs_statistics_update) return; ...
}
// (deletion paths did nothing about stats)

// after
export async function updateAssessmentStatistics(
  assessment_id: string, { force = false }: { force?: boolean } = {},
) {
  ... if (!force) { if (!needs_statistics_update) return; } ...
}
async function deleteAssessmentInstance(...) {
  ...delete...
  await updateAssessmentStatistics(assessment_id, { force: true });
}
async function deleteAllAssessmentInstancesForAssessment(...) {
  ...delete...
  await updateAssessmentStatistics(assessment_id, { force: true });
}
```

## Why correct
The recompute query aggregates over current `assessment_instances`; after deletion
that set shrinks (or empties), so forcing it yields the true post-deletion stats.
Forcing only on deletion preserves the gate's original purpose elsewhere (avoid
perpetual recompute while students are actively working).

## Empirical evidence (real numbers, from an actual run)
SQL slice against the warm DB:

| state | score_stat_number | mean |
|---|---|---|
| 2 students (40, 80) computed | 2 | 60.0 |
| delete one, force recompute | 1 | 40.0 |
| delete all, force recompute | 0 | 0.0 |
| (pre-fix) delete all, no recompute | 2 (stale) | 60.0 |

Rendered instructor Assessments page (real artifact):
- BEFORE fix: `02-after-delete-BEFORE-fix-stale.jpg` — Students=2, Mean 60%.
- AFTER fix:  `03-after-delete-AFTER-fix-zeroed.jpg` — Students=0, Mean "—".

## Regression test
`apps/prairielearn/src/lib/assessment.statistics.test.ts` (3 cases):
single-instance delete, last-instance delete, delete-all.
- RED on base: `expected 2 to equal 1`, `expected 1 to equal 0`, `expected 2 to equal 0`.
- GREEN with fix: 3/3 pass.

## Neighbors (no regression)
- `apps/prairielearn/src/tests/assessmentInstancesTrpc.test.ts` — 14/14 pass
  (exercises `deleteAllAssessmentInstancesForAssessment`).
- `apps/prairielearn/src/lib/assessment.test.ts` — 9/9 pass (same module).

## Blast radius
`updateAssessmentStatistics` callers traced:
- `deleteAssessmentInstance`, `deleteAllAssessmentInstancesForAssessment` — now force.
- `instructorAssessments` `/stats/:id` route — unchanged (gate-checked).
- `updateAssessmentStatisticsForCourseInstance` (page + CSV) — unchanged
  (wrapped so the async iteratee no longer leaks an index into the new options arg).
No other consumer of the changed symbol exists.
