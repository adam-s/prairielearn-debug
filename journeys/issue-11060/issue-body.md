## Deleted student instances still count towards assessment statistics

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/11060

On the instructor **Assessments** page, the Students / Scores / Mean Score / Mean
Duration columns keep showing values computed from assessment instances that have
since been deleted. The aggregate statistics never refresh after a deletion.

### Steps to reproduce

1. Create an assessment and have students complete instances (e.g. scores 40 and 80).
2. Open the instructor Assessments page once so statistics compute (Students=2, Mean=60%).
3. Delete all of that assessment's student instances.
4. Reload the Assessments page → it still shows Students=2, Mean=60%.

### Expected vs actual

- **Expected:** after deletion the assessment shows Students=0 and Mean Score "—".
- **Actual:** it keeps showing the pre-deletion Students/Mean.

### Root cause

Statistics are recomputed only when a "needs update" gate fires:

```sql
EXISTS (SELECT 1 FROM assessment_instances ai
        WHERE ai.assessment_id = a.id
          AND ai.modified_at > a.statistics_last_updated_at - interval '1 minute')
```

Assessment instances are **hard-deleted**, so a deletion removes the very rows the
gate inspects. The gate can therefore never detect a deletion, and the stored
`score_stat_*` columns stay frozen. This affects full deletion (zero remaining)
and realistic partial deletion alike.

### Evidence (real rendered page)

Before — instances deleted but stats still show 2 students / 60%:

![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-11060/evidence-assets/02-after-delete-BEFORE-fix-stale.jpg)

After the fix — recomputed to 0 students / "—":

![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-11060/evidence-assets/03-after-delete-AFTER-fix-zeroed.jpg)

A fix is proposed in the linked pull request.
