# issue-10447: Inconsistent headings

Source: https://github.com/PrairieLearn/PrairieLearn/issues/10447

## Problem
The issue asks for a consistent, screen-reader-friendly heading structure across
pages, and to "implement that method throughout." Two merged PRs established the
standard and applied it broadly:
- #10440 "Add semantic headings" — every page gets an `<h1>` (often
  `visually-hidden`), usually placed in the primary card header.
- #10483 "Add semantic headings to pages with multiple cards" — on pages with
  multiple cards, **each `card-header` becomes a semantic heading** (`<h2>`), so a
  screen-reader user can jump between page regions by heading.

One concrete page was **missed** by #10483: the instructor **Grading Job** page
(`/pl/.../grading_job/:job_id`). It has three cards, but only the first has a
semantic heading. The other two card headers are plain `<div class="card-header">`
text, so they are invisible to screen-reader heading navigation.

## Reproduce
1. As an instructor, open a grading job page: `/pl/course/:id/grading_job/:job_id`
   (or the course-instance variant). Any graded job works.
2. Extract the heading outline (all `h1`-`h6` in document order).
3. Observe: the only heading is the page `<h1>` ("Grading Job N"). The "Downloads"
   card (when present) and the "Job Output" card render their titles as a
   non-heading `<div class="card-header">` -> the heading outline is just `[h1]`
   and the two sections are unreachable by heading navigation.

## Expected vs Actual
- Expected (the standard set by #10483 - see sibling `instructorAssessmentInstance`):
  `h1` (page) then one `h2` per card-header -> outline `[h1, h2, h2]`, no skipped
  levels, exactly one `h1`.
- Actual: outline is `[h1]`; "Downloads" and "Job Output" are non-heading `<div>`s.

## Root-cause hypothesis
Frontend / server-rendered markup. The page render function predates the
#10483 sweep and was not updated, so two of its `card-header`s never became
semantic headings.

Ring-0 suspect file:
`apps/prairielearn/src/pages/instructorGradingJob/instructorGradingJob.html.ts`
- line ~100: `<div class="card-header ...">Downloads</div>`
- line ~174: `<div class="card-header ...">Job Output</div>`

Established sibling idiom to mirror:
`apps/prairielearn/src/pages/instructorAssessmentInstance/instructorAssessmentInstance.html.tsx`
(`<div class="card-header ...">` containing `<h2>...</h2>`).

## Smallest-sufficient fix
Wrap the two card-header texts in `<h2>`, matching the sibling page. This yields a
clean `h1 -> h2, h2` outline with no skipped levels and exactly one h1, with no
visual change beyond the card-header text now being an `<h2>`.

## Layer
Slice / component render: `InstructorGradingJob({ resLocals, gradingJobRow })` is a
pure render function (idiom: `authLogin.test.ts` renders a `.html.ts` page directly
with `assets.init()`), so the smallest sufficient layer is a co-located vitest
that renders the component and parses the heading outline - this doubles as the
regression test. Screenshots from the live stack confirm visual parity.
