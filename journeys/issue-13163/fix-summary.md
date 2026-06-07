# Fix summary — issue-13163: Manual grading "Next" not redirecting

## Symptom
On the instructor manual-grading instance-question page, with **"Skip graded
submissions" unchecked**, clicking **"Next"** does not advance to another
submission — it redirects back to the assessment-question overview page,
stranding the grader. (Data-dependent, which is why it "couldn't be reproduced
locally" but was seen in production.)

## Root cause
`select_next_instance_question` (apps/prairielearn/src/lib/manualGrading.sql),
used by `nextInstanceQuestionUrl`, applied a post-CTE filter:

```sql
WHERE ($skip_graded_submissions OR prior_iq_stable_order IS NULL
       OR iq_stable_order > prior_iq_stable_order)
```

In non-skip mode this keeps **only** submissions whose pseudo-random stable order
is *strictly greater* than the prior submission's. There is no wrap-around, so as
soon as the prior submission is the one with the maximum stable order in the set,
no candidate qualifies, the query returns NULL, and `nextInstanceQuestionUrl`
falls back to the overview URL. Every submission with a lower stable order is then
unreachable via "Next".

stable_order(id) = ((id % 21317) * 45989) % 3767

## Fix
Remove the strict-`>` WHERE filter. The existing ORDER BY already implements
correct wrap-around:

```sql
ORDER BY
  CASE ... END ASC,
  iq_stable_order > prior_iq_stable_order DESC,  -- next-greater first
  iq_stable_order ASC,                            -- then lowest (wrap-around)
  id ASC
LIMIT 1
```

It prefers the next-greater stable order; when none exists it wraps to the lowest.
The prior submission itself is already excluded earlier (`iq.id != $prior_…`), so
a single click never returns to it — unless it is the only candidate, in which
case there genuinely is no next and the overview fallback is correct.

`skip_graded_submissions=true` is unaffected: that mode only restricts to
`requires_manual_grading` (a separate clause inside the CTE) and never depended on
the removed filter.

## Files changed
- apps/prairielearn/src/lib/manualGrading.sql — remove strict-`>` filter; document wrap-around ordering.
- apps/prairielearn/src/tests/manualGrading.test.ts — regression test (RED on base, GREEN with fix).

## Verification (empirical)
- **SQL probe** (live DB): prior=max-order, skip=false → BASE returns 0 rows (bug);
  FIXED returns the lowest-order submission (wrap-around).
- **Red-team siblings:** only-one-submission → no next (overview, correct);
  prior=NULL entry → lowest; skip=true → next ungraded (unchanged). All pass.
- **Browser before/after:** from the max-order submission with skip unchecked,
  "Next" landed on `.../assessment_question/214` (overview, BROKEN) before the fix
  and on `.../instance_question/1003` (next submission, FIXED) after.
- **Regression test:** RED on base (Location = overview), GREEN with fix.
- **Neighbor suite:** all 152 tests in manualGrading.test.ts pass with the fix.
- **Query perf audit:** EXPLAIN ANALYZE — identical plan shape (same index scans,
  same Sort→Limit 1); removing the filter adds no work (cost ~26.28 both).

## Second symptom (from the issue) — already resolved on master
The issue also notes that without student-data-editor permission, "Next" gave an
access-denied screen. On current master the POST handler already gates the
`next_instance_question` action on `has_course_instance_permission_view` (not
`_edit`), so a viewer can use "Next". No change needed.
