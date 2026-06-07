# Fix summary — issue #669 "Incorrect assessment instance duration for Exam?"

**Outcome: ALREADY-RESOLVED on current master.** No source change. File a fork
close-suggestion issue (Part I) with empirical proof + cross-reference to #2364.

## Problem (as reported, 2017)
A timed **Exam** instance's reported `duration` came out ~**2×** the real elapsed
time: a 13:00→13:45 (45-minute) span was shown as **1h31m**; another reporter saw
**2h58m** for "~double the actual duration."

## Root cause (historical)
In May 2017 `assessment_instances.duration` had **two sources of truth**:
- **Incremental** — `sprocs/submissions_insert.sql` did `ai.duration = ai.duration + delta`
  on every submission (delta = gap since the per-user-global `last_accesses`, capped 1h),
  accumulating a running total as the student worked.
- **From-scratch recompute** — the `assessment_instances_duration` sproc.

The exam close/grade path combined the already-accumulated value with a fresh
recompute, so the same elapsed time was counted twice → the ~2× the reporters saw.

## What resolved it (already on master)
- **`684f19e0c` "shift exam grading into lib/question" (2017-08-07)** — closing now
  recomputes the duration fresh and **REPLACES** the stored value
  (`duration := assessment_instances_duration(...)`; `SET ... duration = duration`)
  instead of adding to an accumulated total.
- **#9434** later removed the incremental `+= delta` accumulation entirely.
- **#10309** inlined the duration sproc into the `close_assessment_instance` query.

Today duration is a single `sum(gap)` over the sorted activity events (instance
start + submissions), computed once at close. It structurally cannot double.

## Evidence (empirical, run against the warm pl-issue-669 container)

### 1. SQL slice — current code is correct across every Exam shape
`journeys/issue-669/slice-duration.sql` crafts instances with known timelines and
runs the verbatim `close_assessment_instance` duration vs the true wall-clock span:

| scenario | type | true wall | computed |
|---|---|---|---|
| 13:00→13:45 (4 subs) | Exam | 00:45:00 | **00:45:00** |
| start, +30m, idle 2h, +150m | Exam | 02:30:00 | **02:30:00** |
| start only | Exam | 00:00:00 | **00:00:00** |
| 8 rapid subs | Exam | 00:20:00 | **00:20:00** |
| 2 same-instant subs | Exam | 00:45:00 | **00:45:00** |
| continuous 3h | Exam | 03:00:00 | **03:00:00** |
| start,+30m,idle 2h,+150m | Homework | 02:30:00 | **00:30:00** (idle gap dropped) |

Every Exam: `computed == true_wall`. No doubling. (Homework correctly drops the
>1h idle gap — that is #2364's behavior, unchanged.)

### 2. Regression test — red↔green proof the bug WAS real
`apps/prairielearn/src/tests/examDurationNoDoubling.test.ts` drives the real
`gradeAssessmentInstance({ close: true })` path on a multi-submission exam,
pre-loads a stale stored duration (standing in for the historical incremental
total), and asserts the closed duration equals the wall-clock span:
- **GREEN on current master** (recompute replaces the stale value): `2700s` ≈ 45m.
- **RED with an in-place toggle** that re-creates the bug (`duration = ai.duration + recompute`):
  `AssertionError: expected 5100 to be close to 2700` — i.e. 40m stale + 45m = 85m, doubled.
  Toggle reverted; worktree clean except the two new test files.

## Neighbors (all GREEN, no triage needed)
- `examDurationNoDoubling.test.ts` (mine) — 1 test.
- `afterCompleteVisibility.test.ts` (same close/grade path) — 10 tests.
- `exam.test.ts` (full exam lifecycle incl. close + duration) — 2609 tests.

## SQL performance audit
N/A — no query changed (the resolution is years-old on master; we add only a test).

## Double-up / duplicate verdict
Issue #669 and **#2364** ("Don't use 1-hour idle timeout when computing duration of
timed exams") are the **same modern code path** (`close_assessment_instance` duration)
with **distinct historical root causes**:
- **#669** = over-count / **doubling** (incremental accumulation + recompute).
- **#2364** = under-count to **0** (Homework idle filter wrongly applied to a single >1h Exam gap).
The single modern recompute resolves both. A sibling journey already verified #2364
is resolved and published a regression test (`examDurationIdleTimeout`) on that path.
This journey's test is **complementary** (it pins the no-doubling guarantee, which
#2364's two-event test does not exercise) and the close-suggestion references #2364.
