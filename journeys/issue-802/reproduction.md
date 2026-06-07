# issue-802: Problem when switching to "singleVariant:true" after students started working on the problem

Source: https://github.com/PrairieLearn/PrairieLearn/issues/802

## Problem
On a Homework assessment, a question that starts as `singleVariant:false` gives each
attempt a fresh variant. PrairieLearn **closes** a homework variant (`variants.open = FALSE`)
as soon as it is graded correct (or hits `tries_per_variant`). If the instructor then flips
the question to `singleVariant:true` and re-syncs, the student's already-answered variant is
still closed, so the next page load discards it and generates a **brand-new variant** with
different random parameters. The student's previously-correct submission no longer matches the
(new) correct answer — it appears as "correct answer marked incorrect", fixed only by
regenerating the question instance.

## Reproduce
1. HW assessment, question A with `singleVariant:false` (random params, e.g. addNumbers).
2. Student opens A -> variant V1 (open=true). Submits the CORRECT answer -> graded correct.
   Grading closes V1 (`open=false`) because the question is *not* single-variant.
3. Instructor edits question A: `singleVariant:true`. Re-sync the course.
4. Student reloads A. `ensureVariant(require_open=true)` is called (Homework path).
   `select_variant_for_instance_question` filters `require_open` -> V1 (open=false) is skipped
   -> a NEW variant V2 is generated with different random numbers.
5. The student now faces a different question; their banked correct answer is effectively lost.

## Expected vs Actual
- Expected: after flipping to `singleVariant:true`, the student keeps working on the SAME
  variant they already answered (single_variant questions are meant to reuse one variant).
- Actual: a new variant with different params replaces the answered one.

## Root-cause hypothesis
SQL / variant-selection. The homework variant-close-on-grade logic
(`models/grading-job.sql` -> `updated_variant.open`) closes non-single-variant homework
variants, and `ensureVariant`/`select_variant_for_instance_question`
(`lib/question-variant.ts` + `.sql`) is called with `require_open=true` for homework
(`lib/question-render.ts:518`). For a single_variant question, requiring the variant be OPEN
is wrong — single_variant questions intentionally keep one (possibly closed) variant forever,
and the close state is irrelevant. The fix is to not require an open variant when the
question is single_variant.

Ring-0 suspect files for trace injection:
- apps/prairielearn/src/lib/question-render.ts (line ~518, require_open computation)
- apps/prairielearn/src/lib/question-variant.ts (selectVariantForInstanceQuestion / ensureVariant)
- apps/prairielearn/src/lib/question-variant.sql (select_variant_for_instance_question)

## Issue body
```
I had a homework set open, students started working on it. After a while, i switched some questions (v3, download a data file with random numbers in it) to "singleVariant:true". Students (not sure if everyone) the started reporting that correct answers were marked incorrect and I verified that at least in one instance. Question worked fine otherwise (before switching to singleVariant:true and also after switching to that but running on my local machine). Removing singleVariant:true and generating a new question instance fixed the problem for the students.
```
