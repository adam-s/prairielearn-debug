# issue-11060: Deleted student instances still count towards statistics

Source: https://github.com/PrairieLearn/PrairieLearn/issues/11060

## Problem
On the instructor Assessments page, the Students / Scores / Mean Score / Mean Duration
columns keep showing values computed from assessment instances that have since been
deleted. The aggregate stats never refresh after a deletion.

## Reproduce
1. Create an assessment, have students complete instances (e.g. scores 40 and 80).
2. View the instructor Assessments page once so statistics compute (Students=2, Mean=60%).
3. Delete all of that assessment's student instances.
4. Reload the Assessments page → it still shows Students=2, Mean=60% (stale).

## Expected vs Actual
- Expected: after deletion, the assessment shows Students=0 and Mean Score "—".
- Actual: it keeps showing the pre-deletion Students/Mean.

## Root-cause hypothesis  (CONFIRMED)
SQL / refresh-gate logic. Stats are recomputed only when the "needs update" gate
fires. The gate (`BLOCK select_assessment_needs_statistics_update`, mirrored in
`models/assessment.sql` and `select_assessments_for_statistics_update`) is:

    EXISTS (SELECT 1 FROM assessment_instances ai
            WHERE ai.assessment_id = a.id
              AND ai.modified_at > a.statistics_last_updated_at - interval '1 minute')

Assessment instances are **hard-deleted** (no soft delete). A hard DELETE removes
the only rows the gate inspects, so a deletion can never make the gate fire — the
stored stats are frozen at their pre-deletion value. This affects both full
deletion (zero remaining) and realistic partial deletion (remaining rows older
than the last stats compute).

Ring-0 suspect: `apps/prairielearn/src/lib/assessment.ts`
  (`updateAssessmentStatistics`, `deleteAssessmentInstance`,
   `deleteAllAssessmentInstancesForAssessment`)
and the gate query in `apps/prairielearn/src/lib/assessment.sql`.

## Empirical evidence
- SQL slice (`repro.sql`) against the warm DB, real numbers:
  - after compute (2 students 40/80): `score_stat_number=2, mean=60.0`
  - after deleting all instances: gate `needs_statistics_update = f`
  - stored stats stay `2 / 60.0`; correct recompute would be `0 / 0`.
- Realistic partial delete (settled instances): gate also `f` → bug is general.
- Rendered before/after of the real Assessments page (see screenshots):
  - `02-after-delete-BEFORE-fix-stale.jpg`: row shows Students=2, Mean 60%.
  - `03-after-delete-AFTER-fix-zeroed.jpg`: row shows Students=0, Mean "—".
