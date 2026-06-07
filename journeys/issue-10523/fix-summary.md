# Fix summary — issue #10523: points/percentage edit popover styling

**Upstream:** https://github.com/PrairieLearn/PrairieLearn/issues/10523 (OPEN, no PR)

## Problem
On the instructor **assessment instance** page, the *Change total points* and
*Change total percentage score* edit popovers render their trailing addon
(`/<max_points>` and `%`) as a bare, unstyled span floating at the far right of
the popover — detached from the input, with no grey background, border, or
padding. This is the "trailing information doesn't display correctly" reported
in the issue's screenshot.

## Root cause
Both popover forms in
`apps/prairielearn/src/pages/instructorAssessmentInstance/instructorAssessmentInstance.html.tsx`
use the **Bootstrap 4** class `input-group-addon` for the trailing span.
That class was **removed in Bootstrap 5** (renamed to `input-group-text`). PL is
on `bootstrap@^5.3.8`, and `input-group-addon` appeared in **only this one file**
with no CSS shim — so the span got zero input-group styling. Confirmed via the
rendered popover's computed style (see Evidence).

This is a leftover from the BS4 → BS5 migration. The per-question edit popover
(`apps/prairielearn/src/components/EditQuestionPointsScore.tsx`) — the same form
with the same `/${max}` and `%` trailing text — already uses the BS5-correct
`input-group-text`; the total-points/score popovers simply weren't migrated.

## The change
`EditTotalPointsForm` and `EditTotalScorePercForm`:
```diff
-          <span class="input-group-addon">/${resLocals.assessment_instance.max_points}</span>
+          <span class="input-group-text">/${resLocals.assessment_instance.max_points}</span>
...
-          <span class="input-group-addon">%</span>
+          <span class="input-group-text">%</span>
```
Two lines. Mirrors the sibling `EditQuestionPointsScore` idiom and the 7 other
files in the app that use `input-group-text`.

## Evidence (empirical, from a real rendered run)
Rendered the actual Bootstrap popover in the browser (instructor persona,
`/pl/course_instance/1/instructor/assessment_instance/1`), opened each popover,
and read the trailing span's computed style:

| addon property | before (broken) | after (fix) |
|---|---|---|
| class | `input-group-addon` | `input-group-text` |
| background-color | `rgba(0,0,0,0)` transparent | `rgb(248,249,250)` grey |
| border-top-width | `0px` | `1px` |
| padding-left | `0px` | `12px` |
| display | `block` (wraps below) | `flex` (attached) |

Screenshots (tight popover element):
- before: `screenshots/points-popover-el.jpg`, `screenshots/score-popover-el.jpg`
- after:  `screenshots-after-fix/points-popover-el.jpg`, `screenshots-after-fix/score-popover-el.jpg`

## Tests
- **Regression test** added to `apps/prairielearn/src/tests/instructorAssessment.test.ts`
  (blocks 11 + 13, the existing edit-total-points / edit-total-score-perc form
  tests): asserts the popover's `data-bs-content` contains `.input-group-text`
  and **no** `.input-group-addon`.
  - **RED on base** (2 failed) — broken markup has no `.input-group-text`.
  - **GREEN with fix** — all **186** tests in the file pass.
- **Neighbors:** entire `instructorAssessment.test.ts` (184 other tests) stays green.

## Red-team
- `grep input-group-addon` over `apps/` + `packages/` → **zero** remaining after fix.
- Sibling popover `EditQuestionPointsScore.tsx` already correct (untouched) — fix
  brings the total-points/score popovers in line with it.
- No custom CSS overrides `input-group-text`; it is stock Bootstrap and
  theme-aware, so dark mode is handled by Bootstrap itself (the broken
  `input-group-addon` had no styling in any theme).

## BS4/BS5 note (from the issue)
The issue asked to "test compatibility with both BS4 and BS5." The codebase is
now **BS5-only** (`bootstrap@^5.3.8`); there is no BS4 path left to support, so
the correct fix is simply the BS5 class. (`input-group-addon` was the BS3/early
class; `input-group-text` is correct for BS4.4+ and BS5 alike.)

## Files changed
- `apps/prairielearn/src/pages/instructorAssessmentInstance/instructorAssessmentInstance.html.tsx` (2 lines)
- `apps/prairielearn/src/tests/instructorAssessment.test.ts` (+14, regression test)
