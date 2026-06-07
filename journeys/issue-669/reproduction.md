# issue-669: Incorrect assessment instance duration for Exam?

Source: https://github.com/PrairieLearn/PrairieLearn/issues/669 (open, filed 2017-05-26)

## Problem
Reporters saw a timed **Exam** assessment instance's reported `duration` come out
at roughly **TWICE** the real elapsed time. Concrete example from the thread: a
student who went **13:00 → 13:45** (a 45-minute span) was shown **1h31m** (~2×).
A second reporter saw **2h58m** for "~double the actual duration."

## Reproduce (historical, pre-fix)
1. Student starts a timed Exam instance (sets `ai.date` and, in the 2017 code,
   `last_accesses.last_access` for the user).
2. Student makes several submissions over the working window.
3. Each submission ran `submissions_insert`, which did `ai.duration = ai.duration + delta`
   (delta = gap since last access, capped at 1h) — accumulating duration incrementally.
4. On close/grade, that already-accumulated `ai.duration` was combined with a
   fresh recompute, **doubling** the value shown in the instructor view.

## Expected vs Actual
- Expected: Exam duration = wall-clock span of the activity (start → last event),
  e.g. 45m for 13:00→13:45.
- Actual (2017): ~2× the span, e.g. ~1h31m.

## Root-cause hypothesis  →  CONFIRMED
SQL / duration computation. The historical bug was **two sources of truth** for
`assessment_instances.duration`: an **incremental `+= delta`** maintained on every
submission (`sprocs/submissions_insert.sql`) **plus** a from-scratch recompute,
which together double-counted.

Ring-0 suspect file (modern): `apps/prairielearn/src/lib/assessment.sql`,
BLOCK `close_assessment_instance` (the duration computation). Historical:
`sprocs/submissions_insert.sql` (`ai.duration + delta`) and
`sprocs/assessment_instances_close.sql` (introduced the recompute-and-REPLACE).

## Resolution (already on master)
Fixed by **`684f19e0c` "shift exam grading into lib/question" (2017-08-07)** —
~2.5 months after the issue. It made closing compute the duration **fresh** and
**REPLACE** the stored value:
```
duration := assessment_instances_duration(assessment_instance_id);
UPDATE assessment_instances SET open = FALSE, ..., duration = duration ...
```
The incremental `+= delta` accumulation was later removed entirely (#9434). The
duration sproc was inlined into `close_assessment_instance` in #10309. Today
duration is a single `sum(gap)` over sorted activity events — it cannot double.

## Relationship to #2364 (same code path, distinct root)
- **#669** (this) = **over-count / doubling** from incremental accumulation.
- **#2364** = **under-count to 0** when a single >1h Exam gap was dropped by the
  Homework idle filter; fixed by `a.type != 'Homework' OR gap < '1 hour'`.
Both are now resolved by the single modern recompute in `close_assessment_instance`.
A sibling journey already published #2364's regression test (`examDurationIdleTimeout`).

## Classification
ALREADY-RESOLVED (Part I). File a fork close-suggestion issue with empirical
proof + cross-reference to #2364. No PR (nothing to fix on master).
