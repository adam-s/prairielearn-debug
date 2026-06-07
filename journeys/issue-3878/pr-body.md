# Description

**What this fixes:** When real-time grading is disabled, a question whose most-recent submission is invalid is now graded against the student's last *valid* submission instead of silently receiving 0 points.

**Upstream issue:** [`PrairieLearn/PrairieLearn#3878`](https://github.com/PrairieLearn/PrairieLearn/issues/3878)
closes #24

**Root cause:** With `allowRealTimeGrading: false`, grading is deferred to assessment close. Two guards then conspired to drop a valid earlier answer:
1. `selectSubmissionForGrading` (`apps/prairielearn/src/lib/grading.ts:317`) selected only the single most-recent submission (`select_last_submission_of_variant`); if it was non-gradable it returned `null` and nothing was graded.
2. Even when an older valid submission was graded, `has_newer_submission` in `select_variant_for_grading_job_update` (`apps/prairielearn/src/models/grading-job.sql:99`) was true (the invalid submission is newer), so `updateGradingJobAfterGrading` bailed before updating the instance-question points.

A trace confirmed (1) alone was insufficient: the valid submission (gradable=true) got selected yet points stayed 0, which pinpointed (2) as the second blocker.

**The change (before → after):**

```ts
// lib/grading.ts — before: always the most recent submission
const submission = await sqldb.queryOptionalRow(sql.select_last_submission_of_variant, ...);
// after: when real-time grading is disabled, the most recent *valid* submission
const submission = await sqldb.queryOptionalRow(
  variantData.allow_real_time_grading === false
    ? sql.select_last_gradable_submission_of_variant
    : sql.select_last_submission_of_variant,
  { variant_id }, SubmissionSchema,
);
```
```sql
-- models/grading-job.sql — has_newer_submission: a newer submission only
-- "shadows" this one if it can itself be graded
  AND snew.date > s.date
+ AND snew.gradable IS TRUE
+ AND snew.broken IS NOT TRUE
```
(plus a new `select_last_gradable_submission_of_variant` block selecting the latest `gradable IS TRUE AND broken IS NOT TRUE` submission.)

**Why this is correct:**
- When real-time grading is disabled the student never chooses which submission to grade — grading is automatic at close — so "the last valid answer they had" is the intended thing to grade, exactly as the issue requests.
- An invalid/broken submission can never produce a grade, so it must not (a) be selected for grading nor (b) shadow an older valid submission via the ordering race guard.

**Regression check (blast radius):**
- **Changed symbols:** `selectSubmissionForGrading` (called only by `gradeVariant`, `apps/prairielearn/src/lib/grading.ts`) and the `has_newer_submission` subquery (used only by `updateGradingJobAfterGrading`, `apps/prairielearn/src/models/grading-job.ts:146`).
- **Unchanged behavior:** the real-time-grading-**enabled** path is gated out (`allow_real_time_grading === false` is false there) and still grades exactly the requested submission and refuses invalid ones. The `check_submission_id`-passing callers (`saveAndGradeSubmission`, `question-testing`) are real-time paths and never hit the new branch.
- **Not weakened:** the race guard still fires for two *gradable* submissions (they grade in order); the change only excludes submissions that can never be graded.
- **Red-team (siblings):** real-time enabled + invalid last (unchanged, refuses); only-invalid submissions (returns null → stays ungraded, correct); two valid submissions (newer still shadows older) — none re-create the failure.

**Alternatives considered:**
- Filtering invalid submissions at variant-selection time (`select_variants_for_assessment_instance_grading`) — rejected: it doesn't address the `has_newer_submission` guard and would change which variants are even considered.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** `apps/prairielearn/src/tests/realTimeGradingLastValid.test.ts` — start `exam8-disableRealTimeGrading`, save a valid then an invalid answer to `partialCredit1`, finish; the final assertion fails with `expected +0 to equal 100` (the question scored 0).

**Regression test added:** `apps/prairielearn/src/tests/realTimeGradingLastValid.test.ts` (+ `.test.sql`) — **RED on base** (`score_perc = 0`, `points = 0`), **GREEN with this change** (`score_perc = 100`, `points = 19`). Run it: `pnpm --filter @prairielearn/prairielearn run test src/tests/realTimeGradingLastValid.test.ts`.

**Neighbors (all green with the fix):**
- `realTimeGradingDisabled.test.ts` — 9/9
- `exam.test.ts` — 2609/2609 (includes the `grade-stored-fail` cases that exercise `has_newer_submission`)
- `zoneGradingExam.test.ts` — 345/345
- `gradeRate.test.ts` — 6/6
- `gradingMethods.test.ts` — 68/72; the 4 failing tests are the "External" grading-method cases, which **fail identically on the unmodified base branch** (no external grader available in the test sandbox) — pre-existing, not a regression.

**Manual verification:** as a student, start an `allowRealTimeGrading: false` exam, save a correct answer, then save garbage, then finish — the question now shows full credit instead of 0.
