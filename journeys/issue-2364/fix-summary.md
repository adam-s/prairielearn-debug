# issue-2364 — fix summary

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/2364 (OPEN since 2020)

## Outcome: ALREADY RESOLVED on current master (close-suggestion + regression test)

## Problem (as reported)
A timed (programming) exam where a student opens the single question, leaves for **more than
one hour**, returns and submits one correct answer was reported to compute `duration = 0`
because the >1-hour gap "doesn't count".

## Root cause / mechanism
Assessment-instance `duration` is the sum of time gaps between consecutive activity events
(instance start + each submission), computed in `close_assessment_instance`
(`apps/prairielearn/src/lib/assessment.sql`). Gaps longer than a 1-hour idle window are
dropped — but **only for Homework**. The filter is:

```sql
WHERE a.type != 'Homework' OR gap < '1 hour'::interval
```

For an Exam, `a.type != 'Homework'` is TRUE, so **every** gap is counted in full; the idle
window is Homework-only. The reported symptom would require the idle filter to be applied to
Exams — which it is not.

## Why it is already resolved (history)
- The maintainer (@mwest1066) noted in 2021 that the code "seems to be clearly using
  `inactivity_spacing = '1 year'` for exams" — i.e. exams were already exempt.
- That old sproc (`sprocs/assessment_instances_duration.sql`) used `inactivity_spacing = '1 year'`
  default / `'1 hour'` for Homework. It was converted to the inline query above in upstream
  **#10309** (commit `2866dc063`), which **preserved the exam exemption** verbatim.
- So no version in the current history applies the idle window to exams. The bug does not
  reproduce; there is nothing to fix in the source.

## Empirical proof (real runs against the booted Postgres)

Direct slice of the exact `total_gap` logic, two activity events 90 min apart (one >1h gap):

| Variant | Exam (90-min gap) | Homework (90-min gap) |
|---|---|---|
| **Current master** (`a.type != 'Homework' OR gap < 1h`) | **01:30:00** ✓ | 00:00:00 |
| **Buggy** (idle filter on every type) | **00:00:00** ← reported symptom | 00:00:00 |

Full code-path regression test (`examDurationIdleTimeout.test.ts`) driving the real
`gradeAssessmentInstance({ close: true })`:
- **Green on current master** (2 passed): exam counts the full 90 min (~5400s); homework drops it (0s).
- **Red when the exam exemption is toggled off** (Part I): exam test fails
  `expected +0 to be close to 5400` (duration collapses to 0 — the reported bug); homework still passes.
- Toggle reverted; `git diff` on `assessment.sql` is empty.

## What changed
- **No production source change** (the bug is already resolved).
- Added a regression test that locks in the resolved behavior:
  - `apps/prairielearn/src/tests/examDurationIdleTimeout.test.ts`
  - `apps/prairielearn/src/tests/examDurationIdleTimeout.test.sql`

## SQL performance audit
Not applicable — no production query changed (`assessment.sql` diff is empty). The only SQL
added lives in a test file (CI-only, not on any hot path).

## Red-team (siblings in the same class)
- Timed exam with a >1h gap → full duration (the reported case): correct.
- Homework with a >1h gap → gap dropped (intended idle behavior): correct.
- Exam with no gap > 1h → all gaps counted anyway (exam exemption): unaffected.
- The toggle proves the test fails precisely when the exemption is removed — it is a true guard.

## Double-up
No open upstream PR fixes this issue (verified via timeline + PR search). Not a double-up.
