# Description

**What this is:** A **test-only** contribution. Issue #669 ("Incorrect assessment instance duration for Exam?") is already resolved on `master` — this adds a regression test that pins the *no-doubling* guarantee so a future refactor can't silently reintroduce it. **No source change.**

**Upstream issue:** [`PrairieLearn/PrairieLearn#669`](https://github.com/PrairieLearn/PrairieLearn/issues/669)
closes #<FORK_ISSUE_N>   <!-- the FORK close-suggestion issue (same-repo link) -->

**Background (already-fixed root cause):** A timed Exam's `duration` used to come out ~2× the real elapsed time, because `assessment_instances.duration` was both **accumulated incrementally** (`submissions_insert`: `ai.duration += delta`) *and* recomputed from scratch, and the close path combined the two. Fixed years ago: `684f19e0c` made closing recompute fresh and **replace** the stored value; #9434 removed the incremental accumulation; #10309 inlined the duration sproc into `close_assessment_instance`. Today duration is a single `sum(gap)` over the sorted activity events.

**The behavior being pinned** — `apps/prairielearn/src/lib/assessment.sql`, `BLOCK close_assessment_instance`:

```sql
-- close_assessment_instance computes the duration ONCE and REPLACES the stored value:
SET duration = COALESCE((SELECT duration FROM total_gap), '0 seconds'::interval)
-- total_gap = sum of gaps between consecutive activity events
--   (Exams count every gap; Homework drops gaps > 1 hour)
-- It must REPLACE, not add to, ai.duration — otherwise an Exam's duration doubles.
```

**Why a test (not a fix):** the bug is gone; the risk is regression. The test fails the moment the recompute is changed from *replace* to *add* (or any accumulate-style duration is reintroduced).

**Regression check (blast radius):**
- **Touches:** one new test file pair (`examDurationNoDoubling.test.ts` / `.test.sql`). No product code changed — zero blast radius for behavior.
- **Exercises:** the real `gradeAssessmentInstance({ close: true })` path, the same entry point students/instructors hit on close.
- **Red-team (sibling Exam shapes):** rapid submissions, same-instant submissions, idle gaps, continuous long exams — all compute `duration == wall-clock span` (no doubling). Homework still drops >1h idle gaps (#2364 behavior, unchanged).

**Relationship to #2364:** same code path (`close_assessment_instance` duration), distinct bug — #669 is *over-count/doubling*, #2364 is *under-count to 0* on a single >1h Exam gap. This test is complementary to #2364's (which pins the two-event idle-filter behavior); it pins the multi-submission no-doubling behavior.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by the author.

# Testing

**Reproduction (the historical bug):** with the duration recompute toggled from *replace* to *add* (`duration = ai.duration + recompute`), a 45-minute exam with a 40-minute stale stored duration closes at 85 minutes — the test fails:

```
AssertionError: expected 5100 to be close to 2700 +/- 5
```

**Regression test added:** `apps/prairielearn/src/tests/examDurationNoDoubling.test.ts` — RED with that toggle, GREEN on `master` (recompute replaces → 2700s ≈ 45m).
Run it: `pnpm test apps/prairielearn/src/tests/examDurationNoDoubling.test.ts`

**Neighbors:** `afterCompleteVisibility.test.ts` (10) and `exam.test.ts` (2609, full exam lifecycle incl. close + duration) pass unchanged.

**Manual verification:** instructor → assessment → assessment instances → a closed Exam's reported duration equals the student's actual working window (no doubling).
