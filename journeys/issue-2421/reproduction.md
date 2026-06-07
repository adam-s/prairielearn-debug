# issue-2421: Long words aren't displayed properly, extend past their container border

Source: https://github.com/PrairieLearn/PrairieLearn/issues/2421 (OPEN, no PR)

## Problem
A long unbroken token (e.g. a random test name like `mKtsiDRJyp...XuCoa`, or a URL) in an
external-grader **test-result card title** does not wrap and pushes past the card's right
border. Reporter's screenshot shows it on a `pl-external-grader-results` "Unit Test" card at
1920x1080.

## Reproduce
1. A question with `gradingMethod: External` whose grader returns a test whose `name` is a
   long unbroken string (no spaces/hyphens).
2. View the submission panel → `pl-external-grader-results` renders the test cards.
3. The long `name` in the card header overflows the card border.

## Expected vs Actual
- Expected: the long word wraps inside the card; nothing crosses the border.
- Actual: the unbroken token overflows past the right border of the card header.

## Root-cause hypothesis
Frontend / CSS layout. The test name renders at
`apps/prairielearn/elements/pl-external-grader-results/pl-external-grader-results.mustache:76`
as `<span>{{name}}</span>` inside
`<div class="card-title mb-0 me-auto d-flex align-items-center">` inside a
`button.card-header.d-flex` (Bootstrap 5 flexbox).

The title is a flex item with the default `min-width: auto`, which refuses to shrink below the
intrinsic width of its content. A long unbreakable token therefore forces the flex item wider
than the card, overflowing the border. Plain `overflow-wrap` on the span is not enough inside a
flex item unless the item can shrink (`min-width: 0`); the robust, idiomatic fix is to let the
title both shrink and break long words.

Ring-0 suspect file(s): `apps/prairielearn/elements/pl-external-grader-results/pl-external-grader-results.mustache` (test-title flex item) and the element's CSS `pl-external-grader-results.css`.

Layer: rendered HTML/CSS (no SQL, no Python logic, no TS⇄Python boundary). Reproduce on the
real rendered surface (Bootstrap 5 + local.css + element CSS), screenshot before/after.
