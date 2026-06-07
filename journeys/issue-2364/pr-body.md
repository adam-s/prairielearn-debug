# Description

**What this fixes:** Adds a regression test locking in that the 1-hour idle timeout used when
computing assessment-instance duration applies to **Homework only**, never to (timed) Exams.

**Upstream issue:** [`PrairieLearn/PrairieLearn#2364`](https://github.com/PrairieLearn/PrairieLearn/issues/2364)

**Status: already resolved — this PR is test-only.** The reported symptom (a timed exam
computing `duration = 0` after a >1-hour gap) does **not** reproduce on current master, and no
version in the current history applies the idle window to exams. There is therefore no source
change; this PR adds the missing regression test so the behavior stays correct.

**Root cause (already handled in the code):** assessment-instance `duration` is the sum of
time gaps between consecutive activity events (instance start + each submission), computed in
`close_assessment_instance` (`apps/prairielearn/src/lib/assessment.sql`). Gaps longer than a
1-hour idle window are dropped — but the size filter is gated on `Homework`:

```sql
-- apps/prairielearn/src/lib/assessment.sql  (close_assessment_instance, total_gap)
WHERE a.type != 'Homework' OR gap < '1 hour'::interval
```

For an `Exam`, `a.type != 'Homework'` is TRUE, so the `< 1 hour` filter never applies and the
full gap is counted. This matches the old `assessment_instances_duration` sproc that used
`inactivity_spacing = '1 year'` for exams (which is why @mwest1066 noted in 2021 the code
already looked correct for exams); upstream #10309 (`2866dc063`) converted that sproc to the
inline query above and preserved the exemption.

**Why the behavior is correct:**
- For a timed exam the entire elapsed window between start and submission is legitimate working
  time, so no gap should be discarded — the exemption counts it in full.
- The idle window remains useful for Homework, where a student may walk away overnight; that
  idle time should not inflate the recorded duration.

**Empirical proof (red ↔ green).** Evaluating the exact `total_gap` logic against a real
Postgres, two activity events 90 minutes apart (one >1h gap):

| Variant | Exam (90-min gap) | Homework (90-min gap) |
| --- | --- | --- |
| Current master (`a.type != 'Homework' OR gap < 1h`) | **01:30:00** ✓ | 00:00:00 |
| Idle filter applied to every type (bug recreated) | **00:00:00** | 00:00:00 |

The added test drives the real `gradeAssessmentInstance({ close: true })` path:
- **On master:** both pass — exam ≈ 5400s, homework = 0s.
- **With the exam exemption removed:** the exam case fails `expected +0 to be close to 5400`
  (reproducing the reported `duration = 0`), while homework still passes — so the test fails
  exactly when the resolving behavior is removed.

**Regression check (blast radius):**
- **Changed files:** test-only — `apps/prairielearn/src/tests/examDurationIdleTimeout.test.ts`
  and its `.test.sql`. No production code is touched (`assessment.sql` diff is empty).
- **Unchanged behavior:** the homework idle-window case is asserted alongside the exam case and
  stays green; the exam-exemption path in `close_assessment_instance` is unmodified.
- **Not touched:** the duration *statistics* aggregation later in `assessment.sql`
  (`duration_stats`) is out of scope — it reads the already-computed `duration` and is
  unaffected.
- **Red-team (siblings):** timed exam with a >1h gap (the reported case) → full duration;
  homework with a >1h gap → dropped; exam with no >1h gap → still fully counted. None
  re-create the failure.

**SQL performance audit:** not applicable — no production query changed. The only SQL added is
in a test file, executed once per test, not on any hot path.

**Alternatives considered:**
- *Close the upstream issue with no test.* Rejected — the exemption currently has no dedicated
  regression test, so a future refactor of `close_assessment_instance` could silently
  reintroduce the bug. A focused test is cheap insurance.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** —
  reproduced, diagnosed (already-resolved), and tested with Claude Code via the PrairieLearn
  debug harness; reviewed by @adam-s.

# Testing

**Reproduction (the historical bug):** with the exam exemption removed from the
`close_assessment_instance` gap filter, the added exam test fails with
`expected +0 to be close to 5400` — i.e. a timed exam's duration collapses to 0 for a single
>1-hour gap. Restoring the exemption makes it pass.

**Regression test added:** `apps/prairielearn/src/tests/examDurationIdleTimeout.test.ts`
— passes on current master, fails when the exam exemption is removed.
Run it: `pnpm test apps/prairielearn/src/tests/examDurationIdleTimeout.test.ts`

**Coverage:** the test asserts both the exam case (full duration counted) and the homework
case (idle gap dropped), so it pins the type-conditional behavior rather than just one side.
