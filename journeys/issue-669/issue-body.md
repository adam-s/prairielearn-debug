### Close suggestion — appears resolved on `master`

**Upstream issue:** [`PrairieLearn/PrairieLearn#669`](https://github.com/PrairieLearn/PrairieLearn/issues/669) — "Incorrect assessment instance duration for Exam?"

**Summary:** A timed **Exam** assessment instance's reported `duration` used to come out at roughly **2×** the real elapsed time. This no longer reproduces on current `master`; the duration is computed correctly. Filing as a close suggestion with empirical proof.

> This is a record on my own fork, not an upstream action. The upstream link above is for one-click context only.

---

### What the issue reported (2017)

From the thread: a student who went **13:00 → 13:45** (a 45-minute span) was shown **1h31m** (~2×); another reporter saw **2h58m** for "~double the actual duration." So: Exam duration ≈ **twice** the wall-clock time.

### Why it happened (historical root cause)

At the time, `assessment_instances.duration` had **two sources of truth**:

- **Incremental** — `sprocs/submissions_insert.sql` ran `ai.duration = ai.duration + delta` on every submission (delta = gap since the per-user-global `last_accesses`, capped at 1h), accumulating a running total as the student worked.
- **From-scratch recompute** — the `assessment_instances_duration` sproc (sum of gaps between activity events).

The exam close path combined the already-accumulated value with a fresh recompute, double-counting the same elapsed time — the ~2× users saw.

### What resolved it (already on `master`)

- **`684f19e0c` "shift exam grading into lib/question" (2017-08-07)** — closing now recomputes the duration fresh and **REPLACES** the stored value (`duration := assessment_instances_duration(...)`; `SET ... duration = duration`) rather than adding to an accumulated total.
- **#9434** later removed the incremental `+= delta` accumulation entirely.
- **#10309** inlined the duration sproc into the `close_assessment_instance` query.

Today the duration is a single `sum(gap)` over the sorted activity events (instance start + submissions), computed **once** at close. It structurally cannot double.

`apps/prairielearn/src/lib/assessment.sql`, `BLOCK close_assessment_instance`:

```sql
duration = COALESCE((SELECT duration FROM total_gap), '0 seconds'::interval)
```

where `total_gap` sums the gaps between consecutive events (Exams count every gap; Homework drops gaps > 1 hour). The stored value is **replaced**, never added to.

---

### Proof it's resolved

**Reproduced on:** current `master` (base `e21c3f14`), at the SQL/duration layer (this is a pure backend numeric computation — no rendered surface to screenshot; the DB duration values are the evidence).

#### 1. The current computation is correct across every Exam shape

Crafting Exam/Homework instances with known event timelines and running the verbatim `close_assessment_instance` duration vs the true wall-clock span:

| scenario | type | true wall | computed |
|---|---|---|---|
| 13:00→13:45 (4 submissions) | Exam | 00:45:00 | **00:45:00** |
| start, +30m, idle 2h, +150m | Exam | 02:30:00 | **02:30:00** |
| start only (no submissions) | Exam | 00:00:00 | **00:00:00** |
| 8 rapid submissions | Exam | 00:20:00 | **00:20:00** |
| 2 submissions at the same instant | Exam | 00:45:00 | **00:45:00** |
| continuous, 3h | Exam | 03:00:00 | **03:00:00** |
| start, +30m, idle 2h, +150m | Homework | 02:30:00 | **00:30:00** (idle gap dropped) |

Every Exam: `computed == true_wall`. **No doubling.** (Homework correctly drops the >1-hour idle gap — separate behavior, see #2364.)

#### 2. Regression test, red↔green (the bug *was* real)

I added a PL-idiom test that drives the real `gradeAssessmentInstance({ close: true })` path on a multi-submission exam, pre-loads a stale stored duration (standing in for the historical incremental total), and asserts the closed duration equals the wall-clock span:

- **GREEN on current `master`** — recompute replaces the stale value → `2700s` (= 45m). ✅
- **RED with a one-line in-place toggle** re-creating the bug (`duration = ai.duration + recompute`):

  ```
  AssertionError: expected 5100 to be close to 2700 +/- 5
  ```

  i.e. 40m stale + 45m recompute = 85m — exactly the doubling symptom. The toggle was reverted afterward.

Neighbors all green: `afterCompleteVisibility.test.ts` (10), `exam.test.ts` (2609, full exam lifecycle incl. close + duration).

---

### Relationship to #2364 (same code path, distinct root cause)

This issue and [`PrairieLearn/PrairieLearn#2364`](https://github.com/PrairieLearn/PrairieLearn/issues/2364) both concern the duration computed in `close_assessment_instance`, but they are **different bugs**:

- **#669** (this) — **over-count / doubling**, from the historical incremental accumulation being combined with a recompute.
- **#2364** — **under-count to 0**, when a single >1-hour Exam gap was dropped by the Homework idle filter.

The single modern recompute resolves both. #2364's resolution and a dedicated regression test are tracked separately; the test added here is complementary — it pins the *no-doubling* guarantee, which #2364's two-event test does not exercise.

### Suggested action

Close #669 as resolved (the doubling no longer occurs). The added regression test guards against a future refactor reintroducing an accumulate-instead-of-replace duration bug.

**Environment:** current `master` (`e21c3f14`), reproduced at the SQL/test layer; persona: instructor view of assessment instance duration.
