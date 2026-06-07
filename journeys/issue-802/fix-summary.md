# Fix summary — issue #802

## Issue
https://github.com/PrairieLearn/PrairieLearn/issues/802 — "Problem when switching to
singleVariant:true after students started working on the problem". On a Homework, switching a
question to `singleVariant: true` after students had already submitted made their previously
correct answers show as incorrect.

## Root cause (one sentence)
For Homework, the student question page calls `ensureVariant` with `require_open: true`, so once
a question is flipped to `single_variant` the student's already-answered variant — which Homework
*closes* on a correct grade — is rejected and a brand-new variant with different random parameters
is generated, discarding the answered one.

## The bug mechanism
1. Question starts `singleVariant: false`. Student opens it -> variant V1 (`open = true`).
2. Student submits the correct answer. Homework grading closes a non-single-variant variant
   (`models/grading-job.sql`: `open = FALSE WHEN ... AND NOT single_variant AND ($correct OR ...)`).
   V1 is now `open = false`.
3. Instructor flips the question to `singleVariant: true` and re-syncs.
4. Student reloads. `getAndRenderVariant` -> `ensureVariant(require_open: true)` (Homework) ->
   `select_variant_for_instance_question` filters on `v.open`, so the closed V1 is skipped ->
   a new variant V2 with different random numbers is generated.
5. The student now faces a different question; their banked correct submission no longer applies.

## Fix (smallest sufficient)
`apps/prairielearn/src/lib/question-render.ts` — require an open variant only when the question is
NOT single-variant:

```ts
// before
require_open: !!locals.assessment && locals.assessment.type !== 'Exam',
// after
require_open:
  !!locals.assessment &&
  locals.assessment.type !== 'Exam' &&
  !locals.question.single_variant,
```

A `single_variant` question is meant to reuse one variant forever regardless of its open/closed
state, so requiring it be open is wrong; for non-single-variant questions behavior is unchanged.

## Why correct / blast radius
- The only behavior change is for `single_variant` questions on non-Exam assessments; the
  non-single-variant path is byte-identical, and Exam was already `require_open = false`.
- `require_open = false` reuses the existing `select_variant_for_instance_question` branch
  (`NOT $require_open OR v.open`) — the same branch already taken for Exam, so no new query shape
  and no performance change (no SQL was modified).
- Other `ensureVariant` callers pass `require_open: true` as a hardcoded literal
  (`question-testing.ts`, `admin_queries/generate_submissions.ts`) and are untouched.

## Empirical before/after
- DB/test: regression test `apps/prairielearn/src/tests/singleVariantFlip.test.ts` — RED on base
  (`expected '2' to equal '1'`), GREEN with the fix.
- Browser/DB: `V1=(a=6,b=10) -> reload=(a=5,b=7)` (bug, different question) vs
  `V1=(a=9,b=8) -> reload=(a=9,b=8)` (fixed, same question, correct submission preserved).
- Screenshots: `bug-03-after-flip-DIFFERENT-numbers.jpg` (empty input, new numbers) vs
  `fixed-03-after-flip-SAME-variant-preserved.jpg` (same numbers, 100% retained).

## Red-team (sibling inputs, all hold)
- false->true with INCORRECT prior: an incorrect answer with attempts left leaves V1 open, so it
  is reused either way — no regression.
- true->false: covered by the regression test's revert step — the closed variant is again skipped
  and a fresh one generated (normal Homework behavior restored).
- multiple attempts / single_variant from start: single_variant variants are never closed by
  grading, so they are always reused.
- Exam: `type !== 'Exam'` short-circuits; unchanged.
- Neighbor `homework.test.ts` (full HW variant lifecycle, 3654 tests): all green.

## Neighbor triage
- `homework.test.ts`: 3654 passed with the fix.
- `gradingMethods.test.ts`: 4 "External" subtests fail with `connect ENOENT /var/run/docker.sock`
  (external-grader Docker not available in the warm container) — environmental, unrelated to a
  variant-selection change; 77 of 81 pass. `realTimeGradingDisabled.test.ts`: passed.
