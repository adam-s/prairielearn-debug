## Recompute assessment statistics when instances are deleted

Fixes the behaviour reported in upstream issue
**https://github.com/PrairieLearn/PrairieLearn/issues/11060** — deleted student
instances still count towards an assessment's statistics.

### Before / after (real instructor Assessments page)

Before — all instances deleted, but the row still shows **2 students / 60%**:

![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-11060/evidence-assets/02-after-delete-BEFORE-fix-stale.jpg)

After — recomputed to **0 students / "—"**:

![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-11060/evidence-assets/03-after-delete-AFTER-fix-zeroed.jpg)

### Root cause

Statistics are recomputed only when this gate fires:

```sql
EXISTS (SELECT 1 FROM assessment_instances ai
        WHERE ai.assessment_id = a.id
          AND ai.modified_at > a.statistics_last_updated_at - interval '1 minute')
```

Assessment instances are hard-deleted, so a deletion removes the only rows the
gate inspects. The gate can never observe a deletion, so the stored `score_stat_*`
columns stay frozen at their pre-deletion value. This affects full deletion (zero
remaining) and realistic partial deletion (remaining rows older than the last
compute) alike.

### Fix

`apps/prairielearn/src/lib/assessment.ts` — make deletion drive the recompute,
since deletion is exactly the change the gate cannot detect.

```ts
// updateAssessmentStatistics gains an opt-in force flag:
export async function updateAssessmentStatistics(
  assessment_id: string,
  { force = false }: { force?: boolean } = {},
): Promise<void> {
  await sqldb.runInTransactionAsync(async () => {
    await sqldb.executeRow(sql.select_assessment_lock, { assessment_id });
    if (!force) {
      const needs_statistics_update = await sqldb.queryScalar(
        sql.select_assessment_needs_statistics_update, { assessment_id }, z.boolean(),
      );
      if (!needs_statistics_update) return;
    }
    await sqldb.executeRow(sql.update_assessment_statistics, { assessment_id });
  });
}

// both deletion paths force a recompute over the remaining instances:
await updateAssessmentStatistics(assessment_id, { force: true });
```

No SQL change is needed: `BLOCK update_assessment_statistics` already computes the
correct result over the remaining instances, including zero → `number = 0`.

### Why it's correct

The recompute query aggregates over the current `assessment_instances` set; after
deletion that set shrinks (or empties), so forcing it yields the true post-deletion
statistics. Forcing **only** on deletion preserves the gate's original purpose on
every other path (avoid perpetually recomputing while students are still working).

### Empirical verification (real numbers)

SQL slice against a live DB:

| state | `score_stat_number` | mean |
|---|---|---|
| 2 students (40, 80) computed | 2 | 60.0 |
| delete one + force recompute | 1 | 40.0 |
| delete all + force recompute | 0 | 0.0 |
| pre-fix: delete all, no recompute | 2 (stale) | 60.0 |

### Regression test

`apps/prairielearn/src/lib/assessment.statistics.test.ts` — three cases
(single-instance delete, last-instance delete, delete-all):

- **RED on base:** `expected 2 to equal 1`, `expected 1 to equal 0`, `expected 2 to equal 0`.
- **GREEN with fix:** 3/3 pass.

### Blast radius (every caller traced)

- `deleteAssessmentInstance`, `deleteAllAssessmentInstancesForAssessment` — now
  force a recompute (the fix).
- `instructorAssessments` `/stats/:assessment_id` route — unchanged, still
  gate-checked (`force` defaults to `false`).
- `updateAssessmentStatisticsForCourseInstance` (page + CSV export) — unchanged;
  its `async.eachLimit` iteratee is now wrapped so the iteration index can't leak
  into the new options argument.
- Neighbors verified green: `assessmentInstancesTrpc.test.ts` (14/14),
  `lib/assessment.test.ts` (9/9).

No other consumer of `updateAssessmentStatistics` exists.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
