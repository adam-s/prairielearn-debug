# issue-2422: Discrimination plots do not number correctly with ungraded questions

Source: https://github.com/PrairieLearn/PrairieLearn/issues/2422 (OPEN, filed 2020-04-23, no linked PR)

## Problem
On the instructor assessment statistics page, the "Difficulty vs discrimination"
scatter plot historically numbered its points **1..num_graded** instead of by each
question's real number, whenever some questions were ungraded at stats-compute time.
Reporter: "what should be 3 in the plot is 2 because the actual 2 doesn't have a
grade yet, then 5 became 3, and so on."

## Reproduce (mechanism)
1. Assessment with a mix of graded and ungraded questions (e.g. 5 questions, the
   even ones ungraded / manually-graded-not-yet-graded).
2. Open Course Instance → Instructor → Assessment → Statistics → "Difficulty vs
   discrimination".
3. Read the scatter's point labels (and `#difficultyDiscriminationScatter`'s
   `data-options.labels`).

## Expected vs Actual
- Expected: labels are the real question numbers `[1,2,3,4,5]` — ungraded ones kept.
- Actual (historical, pre-fix): the graded questions are renumbered `[1,2,3]`, so
  real question 3 → "2", real question 5 → "3".

## Root cause (historical) — RESOLVED on current master
The original disc plot (introduced 2016, `80881af19`) fed its labels from a
`question_stats` query that joined through `instance_questions` — so it **only
emitted rows for questions that had been graded**, and used a sequential number
over that filtered set. Ungraded questions vanished and the rest were renumbered
1..num_graded.

**Fixed upstream by PR #2092 (`ecdd90ebe`, 2020-02-26)** — predates the issue
filing by ~2 months; the reporter was on an older release. That commit switched the
plot's data source/labels to `admin_assessment_question_number(aq.id)` over the
full `questions` set (all questions, graded or not). Current master
(`instructorAssessmentStatistics.html.tsx`) keeps that: it builds the scatter from
`rows` (the `questions` SQL BLOCK, no graded filter) with
`labels: rows.map((q) => q.assessment_question_number)`.

## Ring-0 suspect file(s)
- `apps/prairielearn/src/pages/instructorAssessmentStatistics/instructorAssessmentStatistics.html.tsx`
  (the `#difficultyDiscriminationScatter` `data-options.labels`)
- `apps/prairielearn/src/pages/instructorAssessmentStatistics/instructorAssessmentStatistics.sql`
  (the `questions` BLOCK — supplies `assessment_question_number` for every question)

Layer: SQL → server-rendered HTML attribute → client d3 scatter.

## Outcome
Already resolved on master → Part I close-suggestion (fork issue, no PR). Proven by:
non-reproduction on master (labels `[1,2,3,4,5]`), and a behavior test that is GREEN
on master but RED under an in-place toggle recreating the old graded-only +
renumber mechanism (labels `[1,2,3]`).
