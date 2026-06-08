# Description

**What this fixes:** Under an access rule with no credit (`credit = 0`), working a question no longer changes the recorded assessment-instance `points`/`score_perc` — it is left as-is, so a student who never attempted for credit keeps an absent (NULL) score, and a prior for-credit score is not overwritten by later no-credit practice.

**Upstream issue:** [`PrairieLearn/PrairieLearn#958`](https://github.com/PrairieLearn/PrairieLearn/issues/958)

## Before / after (genuine student, no-credit window, 100%-correct answer)

A real enrolled non-staff student answers correctly during a `credit: 0` window. On the student's assessment-overview panel, **Total points** is the value that changes:

| Before (master) | After (this PR) |
| --- | --- |
| ![before — Total points 10/10](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-958/evidence-assets/01-base-student-question-graded.jpg) | ![after — Total points 0/10](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-958/evidence-assets/01-fixed-student-question-graded.jpg) |
| **Total points: 10/10** — the uncredited earned points are recorded. | **Total points: 0/10** — the no-credit attempt records nothing. |

The same `points` value backs the instructor instances row-detail and the score CSV/JSON export, so all three reflect this change. (The instances-list **Score%** bar reads 0% before *and* after — it is already protected from increasing under no-credit by the pre-existing no-decrease floor — so the defect, and this fix, are specifically in `points`.)

**Root cause:** `apps/prairielearn/src/lib/assessment-grading.ts` → `updateAssessmentInstanceGrade`. The function always writes `points`/`score_perc`. Instance-level `points` is *not* credit-limited (`points = min(totalPoints, max_points + max_bonus_points)`), so with `credit = 0` the raw earned points are written. (`score_perc` is forced to 0 then floored by the existing no-decrease clause, so it was already safe — the defect is specifically in `points`.) This is long-standing behavior, preserved from the original `assessment_instances_grade` sproc; #958 asks for the no-credit case to be handled.

**The change (before → after):**

```ts
// after credit is resolved (from the explicit arg, or the last submission):

// before — always fall through and write points/score_perc, even when credit === 0,
//          recording the uncredited earned points onto the instance.

// after — if the effective rule grants no credit, change nothing:
if (credit === 0) {
  return {
    updated: false,
    points: assessmentInstance.points ?? 0,
    score_perc: assessmentInstance.score_perc ?? 0,
  };
}
```

**Why this is correct:**
- `credit` is the single value that already governs scoring in this function; `credit === 0` is exactly "no credit," so the smallest faithful implementation of "do not change points/score at all" is to skip the write and return the unchanged values.
- Returning `updated: false` matches the existing contract callers use to gate the LTI score push, so nothing is pushed when nothing changed.
- Leaves the recorded value untouched: NULL/absent stays absent for a never-for-credit attempt, and a prior for-credit score is preserved against later no-credit practice.

**Regression check (blast radius):**
- **Changed symbol:** `updateAssessmentInstanceGrade`. Callers traced:
  - `models/grading-job.ts` real-time grade + external-grader result — credit from the submission → the targeted "doing a question" paths (skipped only when 0).
  - `lib/assessment.ts` `updateAssessmentInstance` and `lib/regrading.ts` — credit `null` → last submission's credit; consistently skipped if that was 0 (a regrade of no-credit work must not zero the record either).
  - `lib/manualGrading.ts` and `ee/.../ai-grading-util.ts` — pass **`credit: 100`** explicitly → never skipped; instructor/AI actions always apply.
- **Unchanged behavior:** credit-bearing grading (`credit ≥ 1`) is byte-for-byte unchanged; covered by `homework` / `exam` / `activeAccessRestriction` (all green in isolation, plus the credit-bearing control case in the new test).
- **Red-team (siblings):** credit-bearing rule still scores; a student who *did* attempt under no-credit is left unchanged; an existing for-credit score is not overwritten by later no-credit work; multiple rules still resolve to the highest credit. None re-create the failure.
- **Performance:** **N/A — no SQL, query, or schema changed.** The diff is TS control flow (an early return) around existing queries; it removes work in the no-credit case and has no query-plan impact.

# Testing

**Regression test added:** `apps/prairielearn/src/tests/noCreditPoints.test.ts` (+ `.sql`, + testCourse `hw9-noCreditPoints`). It drives the real student grade-submission HTTP flow and reads `assessment_instances.points`/`.score_perc` directly from Postgres.

**RED → GREEN (verified in-container):** with only the `assessment-grading.ts` hunk reverse-applied (test left in place), the two no-credit cases fail on base behavior; with the fix they pass. The credit-bearing control passes in both states.

| scenario | base `points` | fixed `points` | base result |
| --- | --- | --- | --- |
| credit-bearing (control), 100% | 10 (score 100%) | 10 (score 100%) | passes (unaffected) |
| no-credit-only, 100% | **10** (score 0%) | **0** (score 0%) | `expected 10 to equal 0` |
| for-credit 50% then no-credit 100% | **10** (score 50%) | **5** (score 50%) | `expected 10 to equal 5` |

Run it: `pnpm --filter @prairielearn/prairielearn exec vitest run src/tests/noCreditPoints.test.ts`.

**Neighbors / full suite:** the full `apps/prairielearn` vitest suite was run in-container (`vitest run --maxWorkers=2`): **15097 passed**, the only failures being the 4 `gradingMethods` *External* cases that require an external grader (docker-in-docker) unavailable in this environment — identical on the base branch and unrelated to this change. Neighbors of the changed module (`activeAccessRestriction`, `homework`, `exam`, `manualGrading`, `assessmentInstancesTrpc`, `afterCompleteVisibility`, `bonusPoints`, `constantQuestionValue`) all pass.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by the author.
