# issue-2238: Question stats not auto-recalculated if they were never calculated

Source: https://github.com/PrairieLearn/PrairieLearn/issues/2238

## Problem
The cron that picks assessments needing a question-stats recalculation skips any
assessment whose stats were **never** calculated (`stats_last_updated IS NULL`),
because the comparison `ai.modified_at > a.stats_last_updated` is NULL (not TRUE)
when `stats_last_updated` is NULL.

## Reproduce
1. An assessment that has never had stats calculated (`stats_last_updated = NULL`)
   with at least one assessment instance (so `modified_at` is set).
2. Run the `calculateAssessmentQuestionStats` cron.
3. The assessment is not selected → its stats are never calculated.

## Expected vs Actual
- Expected: an assessment with attempts but no prior stats is selected and recalculated.
- Actual: it is never selected; `stats_last_updated` stays NULL forever.

## Root-cause hypothesis
SQL three-valued logic: `x > NULL` is NULL. The recalc gate must treat
`stats_last_updated IS NULL` as "needs recalculation."

Ring-0 suspect file: `apps/prairielearn/src/cron/calculateAssessmentQuestionStats.sql`
(`select_assessments`, the only recalc gate / single source of truth).

## Fix
`AND (a.stats_last_updated IS NULL OR ai.modified_at > a.stats_last_updated)`

## Issue body
```
If `a.stats_last_updated = NULL` then this check will never be true: /pl/api/v1/course_instances/:course_instance_id/assessment_instances/:assessment_instance_id/submissions

And we will thus never recalculate the question stats for assessment `a`.
```
