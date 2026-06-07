# Fix summary — issue 5498: Set variant.broken=true after errors in grade()

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/5498 (OPEN)

## Problem
When a question's `grade()` raises a fatal error, PrairieLearn marks the
*submission* broken but leaves the *variant* not-broken. Because every "skip this
variant / generate a fresh one" gate keys off `variant.broken_at`, the student is
left on a permanently-failing variant with no way to progress — the "errors in
grading code can block students from ever progressing" symptom in the issue
(e.g. an element upgraded so old variant data no longer grades).

## Root cause
The internal grading path computes `hasFatalIssue` and passes `broken: hasFatalIssue`
to `updateGradingJobAfterGrading` (`apps/prairielearn/src/lib/grading.ts`). The
SQL block `update_grading_job_after_grading`
(`apps/prairielearn/src/models/grading-job.sql`) writes that flag to
`submissions.broken` and updates the variant's params/true_answer/num_tries/open
in its `updated_variant` CTE — but never sets `variants.broken_at`. Variant
*generation* already marks the variant broken on a fatal issue (`insert_variant`
sets both `broken` and `broken_at`); grading did not. `broken_at` is the single
source of truth consulted everywhere: `select_variant_for_instance_question`
(new-variant selection), `question-render.ts` (Try-again UI), `freeform.ts`
parse/grade/file guards, and `assessment.ts` (assessment close).

## What changed and why
`apps/prairielearn/src/models/grading-job.sql` — in the `updated_variant` CTE,
when `$broken` is true, mark the variant broken, keeping `broken`, `broken_at`,
and `broken_by` in sync exactly as `insert_variant` does at generation time:

```sql
broken = v.broken OR $broken,
broken_at = CASE WHEN $broken THEN COALESCE(v.broken_at, now()) ELSE v.broken_at END,
broken_by = CASE WHEN $broken THEN COALESCE(v.broken_by, qd.auth_user_id) ELSE v.broken_by END,
```

`s.auth_user_id` is added to the `question_data` CTE so `broken_by` records who
triggered grading (consistent with the `reset_variants_*` model blocks). No
TypeScript change is needed — `$broken` is already passed to this query.

Why correct: this routes grading-time fatal errors into the *same mature,
well-tested broken-variant mechanism* that generation-time fatal errors already
use. Once `broken_at` is set, `ensureVariant` → `selectVariantForInstanceQuestion`
(which filters `broken_at IS NULL`) skips the broken variant and generates a
fresh one — for **singleVariant questions too**, since that gate has no
singleVariant bypass. `COALESCE` preserves the original break time / actor if the
variant was already broken.

## Blast radius (traced)
- **Callers of `update_grading_job_after_grading`:** two — internal grading
  (`grading.ts`, passes `broken: hasFatalIssue`) and external grading
  (`externalGrader.ts`, passes `broken: false` hardcoded). The `CASE WHEN $broken`
  branch is therefore only reachable from internal grading; external grading
  behavior is byte-for-byte unchanged.
- **singleVariant:** the new-variant selection unconditionally filters
  `broken_at IS NULL` (no singleVariant special-case) → a fresh variant is
  generated even for singleVariant questions. Verified in the UI journey.
- **"Previous variants" score panel** (`select_variant_by_instance_question_id`)
  already filters `broken_at IS NULL`, so generation-broken variants were always
  hidden there; making grading-broken consistent does not introduce a *new*
  inconsistency. Verified: the panel renders without error after the fix.
- **Non-fatal grading** (`$broken=false`): `broken_at`/`broken_by`/`broken` are
  left unchanged (the `ELSE` branches) — no behavior change for normal grading.
- **Re-grading:** uses separate grading jobs; the query bails when `graded_at`
  is already set, and `COALESCE` keeps the first break time.

## Evidence (empirical)
- **Regression test** `apps/prairielearn/src/tests/brokenGradingVariant.test.ts`
  (+ `.test.sql`): grades testCourse `brokenGrading` (grade() raises) and asserts
  `variant.broken_at`/`broken_by`/`broken` are set.
  - RED on base (fix toggled off): `expected null to not equal null`.
  - GREEN with fix: 1 passed. (Mechanism pinned via in-place toggle red↔green.)
- **Neighbors:** `homework.test.ts` 3654 passed (includes the brokenGrading
  question + previous-variants rendering). `gradingMethods.test.ts`: the only
  failures are 4 External-grading tests that also fail on the base branch
  (no external grader host in the warm container) — pre-existing/environmental.
- **Before/after student UI** (Playwright, testCourse hw1-automaticTestSuite,
  brokenGrading, as a student):
  - BEFORE `screenshots-before/05-after-try-again.jpg`: after grading + reload
    the student is STUCK on the same broken variant — red "Issue / Error grading
    submission" panel with the Python traceback; "All variants: Open".
  - AFTER `screenshots-after/05-after-try-again.jpg`: after grading + reload a
    FRESH, clean, gradable variant is shown — question prompt, clean input,
    "Save & Grade", "Additional attempts available with new variants". Student
    can progress.
  Artifacts under `/tmp/prairielearn-debug/issue-5498/`.

## Part H — judged against the (CLOSED, unmerged) upstream PR #14133
Issue #5498 has a CLOSED, **not merged** PR #14133 "Mark variant as broken when
grading fails". Solved blind first, then compared:

- **Core fix — essentially the same site and approach.** Both add the broken
  marking to the `updated_variant` CTE of `update_grading_job_after_grading`.
  - Theirs: `broken = v.broken OR $broken` and
    `broken_at = CASE WHEN $broken THEN COALESCE(v.broken_at, now()) ELSE v.broken_at END`.
  - Ours: the same two plus `broken_by` (audit field, matching `reset_variants_*`),
    also COALESCE-guarded. We converged on `COALESCE(v.broken_at, now())` after
    seeing it preserves the first break time across multiple failing submissions.
- **Scope.** Theirs *additionally* refactors the "previous variants" panel
  (new `selectVariantsByInstanceQuestion` without the `broken_at IS NULL` filter,
  threaded through `question-render.ts`, `studentInstanceQuestion.ts`,
  `studentAssessmentInstance.ts`) so broken variants still appear in attempt
  history. That is a deliberate product enhancement, not required to unblock the
  student. Ours is the smallest-sufficient fix: it makes grading-broken behave
  exactly like generation-broken (already hidden from that panel), introducing no
  new inconsistency.
- **Verdict.** For *correctness of the reported bug* the two are equivalent; ours
  is smaller and adds `broken_by` for auditing. Theirs is broader and also
  improves history visibility — a reasonable extra that a maintainer may prefer,
  but separable. Since #14133 was closed unmerged and the issue is still open,
  the minimal fix is a clean, low-risk proposal. If maintainers want broken
  variants visible in history, that can be a follow-up.

## Files changed (worktree-relative)
- `apps/prairielearn/src/models/grading-job.sql` (fix)
- `apps/prairielearn/src/tests/brokenGradingVariant.test.ts` (regression test)
- `apps/prairielearn/src/tests/brokenGradingVariant.test.sql` (test helper)
