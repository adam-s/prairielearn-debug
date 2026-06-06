# Appears resolved on master: submitting to a broken variant returned a raw 500

**Upstream issue:** [`PrairieLearn/PrairieLearn#9291`](https://github.com/PrairieLearn/PrairieLearn/issues/9291) (still open upstream, but the reported defect is fixed in `master`)

## Summary
When an instructor force-broke a variant while a student had the page open, the student's grade submission (carrying the now-stale `__variant_id`) surfaced a raw, unhandled **500**. On current `master` it is a graceful **403 "Cannot submit to a broken variant"** instead.

## Resolution (proof)
Fixed by [#9599](https://github.com/PrairieLearn/PrairieLearn/pull/9599) (commit `94c03c70d`, confirmed an ancestor of `origin/master`) — a user-facing guard at the single student-submission entry point, before grading:

```ts
// apps/prairielearn/src/lib/question-submission.ts:72
throw new HttpStatusError(403, 'Cannot submit to a broken variant');
```

Defense-in-depth remains (`lib/grading.ts` 400, `freeform` raw), but the raw 500 path is no longer reachable from a student submission.

## Regression coverage
A route test (student loads a variant → instructor `reset_question_variants` → student grade-POSTs the stale id → expect 403) is prepared in our debug-harness package — green on `master`, red when the guard is removed.

## Residual (out of scope of the original defect)
The issue title also *suggests* redirecting to a fresh variant with a flash message; that UX nicety is unimplemented (the student currently gets a clean 403 error page). That is a feature/design item, distinct from the resolved raw-error bug.

## Suggested action
Close #9291 as resolved by #9599, or relabel it as a UX enhancement for the redirect+flash.

---
*Filed on a fork as a close-suggestion with reproducible proof; upstream untouched. Investigated with Claude Code via a PrairieLearn debug harness.*
