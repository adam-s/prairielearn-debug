# Fix summary — issue-2422 (Discrimination plot mis-numbering with ungraded questions)

## Verdict: ALREADY RESOLVED on current master → Part I close-suggestion (fork issue, no PR)

## Problem
The "Difficulty vs discrimination" scatter on the instructor assessment statistics
page historically numbered its points 1..num_graded instead of by each question's
real number, when some questions were ungraded at stats-compute time. Reporter:
"what should be 3 is 2 because the actual 2 doesn't have a grade yet, then 5
became 3."

## Root cause (historical)
The 2016 disc plot (`80881af19`) fed labels from a `question_stats` query that
joined through `instance_questions`, so it only emitted rows for **graded**
questions and used a sequential number over that filtered set. Ungraded questions
vanished; the rest were renumbered 1..num_graded.

## The resolving change
PR #2092 (`ecdd90ebe`, 2020-02-26 — ~2 months BEFORE the issue was filed; reporter
was on an older release) switched the plot's label source to
`admin_assessment_question_number(aq.id)` over the full `questions` set (all
questions, no graded filter). Current master keeps this in
`instructorAssessmentStatistics.html.tsx`:
`labels: rows.map((q) => q.assessment_question_number)`, where `rows` come from the
`questions` SQL BLOCK that returns every question with its real number.

## Empirical proof (before / after, all in the harness)
Seed: an Exam with 5 questions; questions 1,3,5 graded (have stats), 2,4 ungraded
(NULL stats).

- **Non-reproduction on master (correct):** the rendered scatter's
  `data-options.labels = ["1","2","3","4","5"]`; `xdata = [55,null,65,null,75]`.
  Screenshot: `screenshots/01-disc-plot-master.jpg` — 3 plotted points labeled
  1, 3, 5 (their real numbers).
- **In-place toggle recreating the old mechanism (buggy):** label source changed
  to `row_number()` over a graded-only filtered set → `labels = ["1","2","3"]`;
  `xdata = [55,65,75]`. Screenshot: `screenshots/01-disc-plot-broken.jpg` — real
  questions 3 and 5 mislabeled "2" and "3" (exactly the reporter's symptom).

## Regression / behavior test (PL idiom)
`apps/prairielearn/src/tests/instructorAssessmentStatisticsDiscrimination.test.ts`
— seeds the graded/ungraded mix, GETs the statistics page, asserts the scatter
labels are `["1","2","3","4","5"]`.
- GREEN on current master.
- RED under the in-place toggle: `[ '1', '2', '3' ]` ≠ `[ '1', '2', '3', '4', '5' ]`.

## Red-team (master query, sibling inputs)
- All graded → 1,2,3,4,5 ✓
- All ungraded → 1,2,3,4,5 ✓ (numbering independent of grading)
- Reordered / gap (delete Q3) → 1,2,4,5 ✓ (real numbers preserved, gap shown)

## SQL perf
No SQL change shipped (the fix already exists on master; the toggle was reverted).
The master `questions` BLOCK already returns all questions; numbering uses the
existing `admin_assessment_question_number` sproc — no plan impact.
