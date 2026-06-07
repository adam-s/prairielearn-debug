# issue-8859: Do not expose students to variants with mustache errors

Source: https://github.com/PrairieLearn/PrairieLearn/issues/8859

## Problem
When `question.html` interpolates a Mustache variable that does not exist in the
question's `data` (e.g. a typo `{{params.contry}}`, or an author who forgot to
set `params.country`), Mustache silently renders it as an empty string. The
student is shown a malformed variant (e.g. "The capital of  is what?") and no
error is logged or surfaced to the instructor.

## Reproduce
1. Create a question whose `question.html` references `{{params.country}}` /
   `{{params.population}}` but whose `server.py` `generate()` never sets them.
2. Open the question preview (same render path a student sees in an assessment).
3. Observe the question text renders with the missing variables blanked out and
   NO course issue recorded.

## Expected vs Actual
- Expected: a template that references a non-existent variable should be treated
  like other question errors — logged and surfaced to the instructor (the issue
  asks for the "broken variant" / error flow), not silently shown to students.
- Actual (base): the variable is silently rendered as an empty string; no signal
  at all.

## Root-cause hypothesis
TS render path. Mustache's default behavior renders missing keys as `''`.
Ring-0 suspect file: `apps/prairielearn/src/question-servers/freeform.ts`,
function `execTemplate` (`mustache.render(rawFile, data)` at ~line 397).

## Key design constraint (from the issue discussion)
Maintainers warned that hard-failing on ALL missing keys would break two
established idioms:
1. Section/inverted-section tags used as conditionals (`{{#x}}…{{/x}}`,
   `{{^x}}…{{/x}}`) deliberately rely on a missing/falsy key.
2. The per-answer submission/grading dictionaries (`submitted_answers`,
   `format_errors`, `feedback`, `correct_answers`, `partial_scores`,
   `raw_submitted_answers`) are legitimately empty before a student submits, and
   questions interpolate their members directly (e.g. `{{submitted_answers.c}}`).

The fix must detect genuine authoring errors WITHOUT regressing either idiom.

## Empirical evidence
- Slice (mustache 4.2.0): `mustache.render('The capital of {{params.country}} …',
  {params:{}})` → `'The capital of  …'` with no error.
- Browser before/after: see `/tmp/prairielearn-debug/issue-8859/screenshots/{before,after}/`.
  - before: question text blanked, no issue panel.
  - after: red "Issue" panel + "Issues 1" badge, message lists the missing vars.
- Neighbor `exampleCourseQuestions.test.ts` caught an over-broad first attempt
  (it flagged `{{submitted_answers.c}}` in `demo/custom/gradeFunction`), which is
  why the optional-container exclusion exists.
