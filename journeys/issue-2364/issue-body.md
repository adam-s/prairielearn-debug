# Appears resolved on master: Don't use 1-hour idle timeout when computing duration of timed exams

### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#2364`](https://github.com/PrairieLearn/PrairieLearn/issues/2364)

**Summary:** The reported symptom — a *timed exam* computing `duration = 0` when a student
leaves for more than one hour between starting and submitting — does **not reproduce on
current master**. The 1-hour idle window is already applied to **Homework only**; exams count
every gap in full. This is a close-suggestion with empirical proof, plus a regression test
(opened as a companion PR) so the behavior stays locked in.

**Affected area:** assessment instance duration computation — `close_assessment_instance` in
`apps/prairielearn/src/lib/assessment.sql` (formerly the `assessment_instances_duration`
sproc that @mwest1066 linked).

**Steps to reproduce (original report):**
1. Create a timed `Exam` assessment with a single question.
2. As a student, start the assessment instance (activity event 1).
3. Wait more than one hour, then submit one answer (activity event 2) and close the instance.
4. Inspect the stored `assessment_instances.duration`.

**Expected:** duration ≈ the full elapsed time (~90 min for a 90-min gap).
**Actual (reported, 2020):** `duration = 0` — the >1h gap was dropped.
**Actual (current master):** `duration ≈ 90 min` — correct. The bug does not occur.

### Why it is resolved

The duration is the sum of gaps between consecutive activity events, with gaps longer than a
1-hour idle window dropped **for Homework only**:

```sql
-- apps/prairielearn/src/lib/assessment.sql  (close_assessment_instance)
WHERE a.type != 'Homework' OR gap < '1 hour'::interval
```

For an `Exam`, `a.type != 'Homework'` is TRUE, so the size filter never applies and the whole
gap is counted. This already matches the old sproc's `inactivity_spacing = '1 year'` for exams
— which is exactly why @mwest1066 commented in 2021 that the code "seems to be clearly using
`inactivity_spacing = '1 year'` for exams." Upstream **#10309** (commit `2866dc063`) converted
that sproc to the inline query above and preserved the exam exemption verbatim. So no version
in the current history applies the idle window to exams.

### Empirical proof

Direct evaluation of the exact `total_gap` logic against a real PrairieLearn Postgres, with
two activity events 90 minutes apart (one >1h gap):

| Variant | Exam (90-min gap) | Homework (90-min gap) |
| --- | --- | --- |
| **Current master** (`a.type != 'Homework' OR gap < 1h`) | **01:30:00** ✓ | 00:00:00 |
| Idle filter applied to *every* type (recreating the bug) | **00:00:00** | 00:00:00 |

A full code-path test driving the real `gradeAssessmentInstance({ close: true })` passes on
current master (exam → ~5400s, homework → 0s). When the exam exemption is removed, the exam
case fails with `expected +0 to be close to 5400` — reproducing the reported `duration = 0`
— confirming the test guards the resolving behavior.

**Environment:** reproduced on `master` (base `e21c3f14`), persona: student, server-side SQL
logic (no UI involved).

### Suggestion

This issue can likely be **closed as resolved**. The companion PR adds a regression test so
the exam exemption can't silently regress.
