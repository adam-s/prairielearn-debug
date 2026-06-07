# Add a regression test for discrimination plot question numbering

> Optional companion to the close-suggestion for [`PrairieLearn/PrairieLearn#2422`](https://github.com/PrairieLearn/PrairieLearn/issues/2422). The bug is **already fixed on `master`** (by #2092); this PR ships **only a regression test** — no behavior change — to guard the fix. Per the "already resolved" path, the primary deliverable is the close-suggestion issue; this PR is here if a guard test is wanted.

# Description

The "Difficulty vs discrimination" scatter on the instructor assessment statistics page once numbered its points `1..num_graded` when some questions were ungraded (upstream #2422). It was fixed by #2092, which made the plot label points with `admin_assessment_question_number(aq.id)` over the full `questions` set. There is currently no test pinning that behavior.

This adds `apps/prairielearn/src/tests/instructorAssessmentStatisticsDiscrimination.test.ts`: it seeds an assessment with 5 questions (3 graded, 2 ungraded), GETs the statistics page, and asserts the scatter's `data-options.labels` are the real question numbers — not a `1..num_graded` renumbering.

No production code changes.

# Testing

- The new test is **green on `master`**.
- It is **red** under an in-place toggle that recreates the original mechanism (label source switched to a `row_number()` over a graded-only filtered set): `AssertionError: expected [ '1', '2', '3' ] to deeply equal [ '1', '2', '3', '4', '5' ]` — confirming it actually pins the fix.

- [ ] The majority of this implementation was written with AI assistance.
