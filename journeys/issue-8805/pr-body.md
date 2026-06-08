# Description

**What this adds:** A regression test for manually grading an instance question that has **no submission** — the path that broke in #8801 and currently has no coverage.

<!-- No before/after screenshots: this PR is test-only and changes no production code or any
     user-facing rendered surface. The regression-catch proof below is the evidence. -->

**Upstream issue:** [`PrairieLearn/PrairieLearn#8805`](https://github.com/PrairieLearn/PrairieLearn/issues/8805) ("Add test for manually grading without submission")

**Context (what is being covered):** When an instance question has no submission, `manualGrading.sql`'s `select_submission_for_score_update` (`LEFT JOIN submissions`) returns a row with `submission_id = NULL`. `manualGrading.updateInstanceQuestionScore` (`apps/prairielearn/src/lib/manualGrading.ts:532`) handles this: it skips the grading-job insert and the submission update (both gated on `current_submission.submission_id`, `manualGrading.ts:687-722`) but still updates the instance question's points/score (`manualGrading.ts:725-748`). The realistic way to reach this with no submission is the instructor **assessment-instance page**: the manual-grading page 404s without a submission, so points are edited via `edit_question_points`, which calls `updateInstanceQuestionScore({ submission_id: null, … })` (`apps/prairielearn/src/pages/instructorAssessmentInstance/instructorAssessmentInstance.ts:170-188`). This is exactly what the bug-fix comment in `components/EditQuestionPointsScore.tsx:75-77` describes.

**The change (test added):**

```ts
// New describe block in apps/prairielearn/src/tests/instructorAssessment.test.ts:
//   - pick an instance question with no submission (HAVING count(submissions) = 0)
//   - assert pre-state: 0 submissions, status 'unanswered', last_grader NULL
//   - POST edit_question_points { points: 4 } from the assessment-instance page
//   - assert: points=4, manual_points=4, score_perc ≈ 4/max*100, last_grader set,
//             requires_manual_grading=false, status still 'unanswered',
//             and STILL 0 submissions and 0 grading jobs
// Plus a new instructorAssessment.test.sql sidecar with the supporting queries.
```

**Why this is correct coverage:**
- It drives the **real route** (`edit_question_points`) end to end, hitting the exact null-`submission_id` branch the #8801 fix protects — not a mock.
- The seed needs no extra fixtures: `helperExam.startExam` already creates instance questions for all exam questions, and the test only submits to two of them, so an unanswered instance question is available for free.
- The assertions pin both the positive outcome (instance-question points recorded) and the invariants that distinguish the no-submission path (no submission created, no grading job created, status stays `unanswered`).

**Regression-catch proof (this is a coverage test, so there is no production change to make red-on-base; instead the test bites when the #8801 fix is reverted) — VERIFIED in a live container:**
- Reverted `apps/prairielearn/src/lib/manualGrading.types.ts` line 61 from `submission_id: IdSchema.nullable()` to `submission_id: IdSchema`.
- `select_submission_for_score_update` returns `submission_id = NULL` for the unanswered question → `SubmissionForScoreUpdateSchema.parse` throws → the new test failed with:
  - `should accept a manual points edit with no submission` → **`AssertionError: expected 500 to equal 200`** (the `edit_question_points` POST returned 500 instead of 200).
  - `should record the points on the instance question` → **`AssertionError: expected +0 to equal 4`** (the score was never recorded because the route threw).
  - All other 190 tests in the file still passed (they all have submissions), so the test bites the regression precisely and nowhere else.
- Restoring the line returned the file to **192/192 passing**. (The toggle is only for proof; it is not part of this PR.)

**Regression check (blast radius):**
- **Production code changed:** none. This PR adds one test file (`instructorAssessment.test.ts` additions) and one SQL sidecar (`instructorAssessment.test.sql`).
- **Unchanged behavior:** the existing sections of `instructorAssessment.test.ts` (running point/score totals in sections 8-16) are untouched; the new `describe` is appended last and only reuses its own `locals` fields. Setting total points/score_perc earlier in the file does not stamp `last_grader` on instance questions (it goes through `update_assessment_instance_score`, which writes only `assessment_instances`/`assessment_score_logs`), so the pre-state assertion is stable.
- **Determinism:** the unanswered question is selected by a deterministic `ORDER BY q.qid LIMIT 1` query; assertions key on values fixed by the POST input and the documented seed defaults (`auto_points`/`manual_points` start at 0; `status` defaults to `unanswered`).
- **No SQL/schema production change** (the only SQL added is a test sidecar of read-only queries) → query performance audit N/A. **No user-facing rendered surface changes** → before/after screenshots N/A.

# Testing

**Coverage added:** `apps/prairielearn/src/tests/instructorAssessment.test.ts` — new `describe('17. manually grade an instance question with no submission')` (+ `instructorAssessment.test.sql`).

**Verified in a live PrairieLearn container (`vitest run apps/prairielearn/src/tests/instructorAssessment.test.ts`):**
- **With the #8801 fix in place (master):** `Test Files 1 passed (1) · Tests 192 passed (192)` — the whole file is green, including all 8 new no-submission assertions.
- **With the #8801 fix reverted:** `Tests 2 failed | 190 passed (192)` — only the two no-submission scoring assertions turn red (500, points=0); the rest stay green.
- **Fix restored:** back to `192 passed (192)`.

Run it: `yarn workspace @prairielearn/prairielearn test src/tests/instructorAssessment.test.ts` (or the repo's standard vitest invocation for a single test file).

**Neighbors:** the rest of `instructorAssessment.test.ts` still passes (all 184 pre-existing tests green alongside the 8 new ones); this file owns its `helperServer.before/after` and shares no global state with other suites.

**Manual verification:** as an instructor (student data editor), open an assessment instance that contains a question the student never answered, click the edit-points control on that question's row, set the points, and confirm the points/score are recorded while the question shows no submission.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — gap analysis, test design, and drafting done with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.
