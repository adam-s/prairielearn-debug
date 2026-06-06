# Description

The question-stats recalculation cron skips any assessment whose stats were **never** calculated (`stats_last_updated IS NULL`), so those stats are never computed. Reported upstream: [`PrairieLearn/PrairieLearn#2238`](https://github.com/PrairieLearn/PrairieLearn/issues/2238).

## Root cause

`select_assessments` (the cron's recalc gate) picks assessments that have an instance newer than the last stats computation:

```sql
AND (ai.modified_at > a.stats_last_updated)
```

In SQL `x > NULL` is NULL (not TRUE), so when `stats_last_updated IS NULL` the assessment is never selected and its stats are never calculated. (`apps/prairielearn/src/cron/calculateAssessmentQuestionStats.sql`)

## The change (before → after)

```sql
-- before
AND (ai.modified_at > a.stats_last_updated)

-- after — also recalculate when stats were never computed
AND (
  a.stats_last_updated IS NULL
  OR ai.modified_at > a.stats_last_updated
)
```

## Why this is correct

- The gate's intent is "needs (re)calculation." An assessment with attempts but no prior stats needs calculation just as much as one with a newer attempt.
- `stats_last_updated IS NULL` is exactly "never calculated," so it belongs in the gate.
- Purely additive: the new clause can only make **more** assessments eligible, never fewer.

## Regression check (blast radius)

- **Changed symbol:** `select_assessments` in `calculateAssessmentQuestionStats.sql` — the only recalc gate (single source of truth).
- **Caller:** the `calculateAssessmentQuestionStats` cron is the only consumer; it iterates the returned ids and calls `updateAssessmentQuestionStatsForAssessment`. No call-site change needed.
- **Unchanged behavior:** assessments with a non-null `stats_last_updated` are gated exactly as before.
- **Red-team — sibling inputs:**

  | stats_last_updated | instances | before | after |
  |---|---|---|---|
  | NULL | ≥ 1 | skipped ❌ | selected ✅ (fixed) |
  | NULL | 0 | skipped | skipped (EXISTS is false — nothing to compute) |
  | set | a newer instance | selected | selected (unchanged) |
  | set | no newer instance | skipped | skipped (unchanged) |

- The only other reader of `stats_last_updated` is a display check in `instructorAssessmentQuestionStatistics.html.tsx` (the "stats have never been calculated" message); it is unaffected and simply resolves once the cron runs.

## Alternatives considered

- `COALESCE(a.stats_last_updated, '-infinity') < ai.modified_at` — equivalent, but the explicit `IS NULL` reads more clearly and matches PL's existing NULL handling style.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Regression test added:** `apps/prairielearn/src/tests/calculateAssessmentQuestionStats.test.ts` — sets an assessment's `stats_last_updated` to NULL, adds an instance, runs the cron, and asserts `stats_last_updated` is stamped (i.e. the assessment was selected and recalculated). **Fails on the base branch (`expected false to be true`), passes with this change.**
Run it: `pnpm test apps/prairielearn/src/tests/calculateAssessmentQuestionStats.test.ts`

**Neighbors:** `cron.test.ts` (3/3) passes.
