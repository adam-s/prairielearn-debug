# Description

**What this fixes:** when a question's `grade()` throws a fatal error, the variant is now marked broken so the student gets a fresh variant instead of being stuck re-grading a permanently-failing one.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5498/evidence-assets/before-student-stuck.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5498/evidence-assets/after-fresh-variant.jpg) |
| *After grading + reload the student is stuck on the same broken variant (error issue persists; "All variants: Open").* | *After grading + reload a fresh, gradable variant is shown — clean input, "Save & Grade", "Additional attempts available with new variants".* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#5498`](https://github.com/PrairieLearn/PrairieLearn/issues/5498)

**Root cause:** the internal grading path passes `broken: hasFatalIssue` to `updateGradingJobAfterGrading` (`apps/prairielearn/src/lib/grading.ts`), but the `updated_variant` CTE in `update_grading_job_after_grading` (`apps/prairielearn/src/models/grading-job.sql`) only writes the flag to the submission — it never sets `variants.broken_at`. Variant *generation* already marks the variant broken on a fatal issue (`insert_variant`); grading did not. `broken_at` is the field every "skip this variant / make a new one" gate keys off.

**The change (before → after):**

```sql
-- update_grading_job_after_grading, updated_variant CTE
-- before: the variant was never marked broken on a fatal grading error
       num_tries = CASE WHEN $gradable THEN v.num_tries + 1 ELSE v.num_tries END,

-- after: mark it broken, keeping broken/broken_at/broken_by in sync as insert_variant does
       broken = v.broken OR $broken,
       broken_at = CASE WHEN $broken THEN COALESCE(v.broken_at, now()) ELSE v.broken_at END,
       broken_by = CASE WHEN $broken THEN COALESCE(v.broken_by, qd.auth_user_id) ELSE v.broken_by END,
       num_tries = CASE WHEN $gradable THEN v.num_tries + 1 ELSE v.num_tries END,
```

(`s.auth_user_id` is exposed in the `question_data` CTE for `broken_by`; no TypeScript change — `$broken` is already passed.)

**Why this is correct:**
- It routes grading-time fatal errors into the same mature broken-variant mechanism that generation-time fatal errors already use: once `broken_at` is set, `ensureVariant` → `selectVariantForInstanceQuestion` (which filters `broken_at IS NULL`) skips the broken variant and generates a fresh one.
- That gate has no `singleVariant` bypass, so it also unblocks `singleVariant` questions — exactly what the issue asked to verify.
- `COALESCE` preserves the original break time / actor if the variant was already broken.

**Regression check (blast radius):**
- **Changed symbol(s):** `update_grading_job_after_grading`. Two callers — internal grading (`grading.ts`, passes `broken: hasFatalIssue`) and external grading (`externalGrader.ts:210`, passes `broken: false`). The `CASE WHEN $broken` branch is only reachable from internal grading; external grading is unchanged.
- **Unchanged behavior:** non-fatal grading (`$broken=false`) leaves `broken*` untouched via the `ELSE` branches; `num_tries`/`open` logic is unchanged. Covered by `homework.test.ts` (3654 tests, green) and `gradingMethods.test.ts` (internal/manual green).
- **Not touched:** the "previous variants" score panel already filters `broken_at IS NULL`, so generation-broken variants were always hidden there; making grading-broken consistent introduces no new inconsistency (panel renders fine after the fix).
- **Red-team (siblings):** singleVariant (verified gets a fresh variant), Exam vs Homework, repeated failing submissions (COALESCE keeps the first break time), and the external path (no change) — none re-create the failure.

**Alternatives considered:**
- Also surfacing broken variants in the attempt-history panel (a separate render refactor) — out of scope for unblocking the student; can be a follow-up.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via a PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** grade testCourse `brokenGrading` (its `grade()` raises); `variants.broken_at` stays NULL and the student is stuck re-grading the same variant.

**Regression test added:** `apps/prairielearn/src/tests/brokenGradingVariant.test.ts` — grades `brokenGrading` and asserts `variant.broken_at` / `broken_by` / `broken` are set. Fails on the base branch (`expected null to not equal null`), passes with this change.

**Neighbors:** `apps/prairielearn/src/tests/homework.test.ts` still passes (includes the brokenGrading question and the previous-variants panel).

**Manual verification:** as a student, grade `brokenGrading`, then reload the question — a fresh gradable variant appears (see before/after above).
