# issue-5498: Set variant.broken=true after errors in grade()

Source: https://github.com/PrairieLearn/PrairieLearn/issues/5498

## Problem
When a question's `grade()` raises a fatal error, PrairieLearn marks the
*submission* broken but leaves the *variant* not-broken (`variant.broken_at`
stays NULL). Because every "skip this variant / generate a fresh one" gate keys
off `variant.broken_at`, the student is left on a permanently-failing variant
with no way to progress — exactly the "blocked from ever progressing" symptom in
the issue (e.g. an element upgraded so old variant data no longer grades).

## Reproduce
1. A Homework assessment containing a question whose `grade()` throws a fatal
   error (the test course already ships `brokenGrading`, whose `grade()` does
   `raise RuntimeError(...)`).
2. Student opens the question (a variant is generated) and clicks **Grade**.
3. Grading runs `grade()`, which throws → a fatal course issue.

## Expected vs Actual
- Expected: the variant is marked broken (`broken_at` set), so the next page
  load / "Try a new variant" generates a fresh variant — the student can
  progress (mirrors how *generation*-time fatal errors already mark the variant
  broken at insert time).
- Actual: only `submissions.broken = true` is set. `variants.broken_at` stays
  NULL, so the same broken variant is reused on every load and re-grade — the
  student is stuck.

## Root-cause hypothesis
TS⇄SQL grading path. The grading code computes `hasFatalIssue` from the course
issues and passes `broken: hasFatalIssue` to `updateGradingJobAfterGrading`. The
underlying SQL block `update_grading_job_after_grading` writes that flag to
`submissions.broken` and updates the variant's params/true_answer/num_tries/open
— but the `updated_variant` CTE never sets `variants.broken_at`/`broken_by`.
Generation already marks the variant broken on a fatal issue; grading does not.

`broken_at` (not the legacy `variants.broken` boolean) is the single source of
truth consulted everywhere: `select_variant_for_instance_question`,
`question-render.ts:383`, `freeform.ts` parse/grade/file guards,
`assessment.ts:299` (assessment close), `models/variant.sql` reset blocks.

Ring-0 suspect file(s) for trace injection:
- `apps/prairielearn/src/models/grading-job.sql` — BLOCK `update_grading_job_after_grading`, the `updated_variant` CTE (the write that is missing `broken_at`).
- `apps/prairielearn/src/lib/grading.ts` — `gradeVariant()` line ~445, where `broken: hasFatalIssue` is passed.

## Note: upstream double-up
Upstream has a CLOSED (not merged) PR #14133 "Mark variant as broken when
grading fails". Per Part H this is solved blind first, then judged against #14133
in fix-summary.md.
