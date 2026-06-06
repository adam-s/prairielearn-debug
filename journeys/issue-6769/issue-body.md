# Appears resolved on master: bad assessment-instance state (Homework→Exam, NULL points_list) crashed the render

**Upstream issue:** [`PrairieLearn/PrairieLearn#6769`](https://github.com/PrairieLearn/PrairieLearn/issues/6769) (still open upstream, but fixed in `master`)

## Summary
After an assessment's type was changed Homework→Exam while a student already had an instance, that instance's `instance_questions.points_list` was NULL; the Exam render branch read it by index and threw `TypeError: Cannot read properties of null` → a 500. **This no longer reproduces on current `master`** — the page degrades gracefully (the available-points cell shows `—`).

## Resolution (proof)
Fixed by [#10030](https://github.com/PrairieLearn/PrairieLearn/pull/10030) (commit `9103950d8`, confirmed an ancestor of `origin/master`), which converted the EJS exam-points partials to TSX with optional chaining:

```ts
// apps/prairielearn/src/pages/studentAssessmentInstance/components/QuestionTableBody.tsx:184
(row.instance_question.points_list_original?.[row.instance_question.number_attempts] ?? 0)
// + points_list?.map(...)
```

The triggering data state is still reachable (the `points_list` columns were never made `NOT NULL`), so this is resolved-by-guarding the read, which is the right layer.

## Regression coverage
A route-render test (create Homework instance → flip type to Exam with NULL points lists → GET the instance page → expect 200) is prepared in our debug-harness package — green on `master`, red when the optional chaining is reverted to raw indexing.

## Suggested action
Close #6769 as resolved by #10030.

---
*Filed on a fork as a close-suggestion with reproducible proof; upstream untouched. Investigated with Claude Code via a PrairieLearn debug harness.*
