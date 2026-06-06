# Appears resolved on master: manual-grading files ZIP named files `null` for users without a UIN

**Upstream issue:** [`PrairieLearn/PrairieLearn#3351`](https://github.com/PrairieLearn/PrairieLearn/issues/3351) (still open upstream, but fixed in `master`)

## Summary
Downloading the manual-grading files ZIP named every file `null` — so they overwrote each other — for any submitter without an institutional UIN. **This no longer reproduces on current `master`.**

## Resolution (proof)
Fixed by [#10950](https://github.com/PrairieLearn/PrairieLearn/pull/10950) (commit `b7dc337ad`, confirmed an ancestor of `origin/master`), which moved filename construction out of NULL-propagating SQL `||` into a null-safe TS `join`:

```ts
// apps/prairielearn/src/pages/instructorAssessmentDownloads/instructorAssessmentDownloads.tsx:339
row.group_name ?? [row.uid, row.uin].join('_')
```

`['uid', null].join('_')` → `"uid_"` (never the literal `"null"`); a nameless file now yields `filename: null`, which the archive loop skips. Root cause: SQL string concatenation returns `NULL` if any operand is `NULL`, so a null `uin` made the whole filename `NULL` → `prefix + null` → the string `"null"`.

## Regression coverage
A pure-function test for `extractFilesForManualGrading` (null-`uin` row → a real, unique filename; nameless file → skipped) is prepared in our debug-harness package — green on `master`, red if the join/guard is reverted.

## Suggested action
Close #3351 as resolved by #10950.

---
*Filed on a fork as a close-suggestion with reproducible proof; upstream untouched. Investigated with Claude Code via a PrairieLearn debug harness.*
