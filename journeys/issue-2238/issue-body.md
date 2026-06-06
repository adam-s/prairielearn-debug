# Question stats are never auto-calculated if they were never calculated before

**Upstream issue:** [`PrairieLearn/PrairieLearn#2238`](https://github.com/PrairieLearn/PrairieLearn/issues/2238)

## Summary

The cron that recalculates assessment question statistics never picks up an assessment whose stats have **never** been calculated (`stats_last_updated IS NULL`). Such an assessment's question stats stay empty indefinitely, even after students take it.

## Cause

The recalc gate (`apps/prairielearn/src/cron/calculateAssessmentQuestionStats.sql`) selects assessments with an instance newer than the last computation:

```sql
AND (ai.modified_at > a.stats_last_updated)
```

In SQL, `x > NULL` evaluates to NULL (not TRUE), so when `stats_last_updated IS NULL` the assessment is never selected.

## Steps to reproduce

1. An assessment that has never had its stats calculated (`stats_last_updated IS NULL`) with at least one assessment instance.
2. Wait for / run the `calculateAssessmentQuestionStats` cron.
3. The assessment is not selected, so its question stats are never computed.

## Expected

An assessment with attempts but no prior stats should be selected and have its stats calculated.

## Fix

Treat a NULL `stats_last_updated` as "needs calculation": `a.stats_last_updated IS NULL OR ai.modified_at > a.stats_last_updated`. A fix with a red→green regression test is in the linked PR.
