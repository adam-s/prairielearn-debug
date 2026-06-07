# issue-14506 — Rubric settings: starting points setting incorrectly handled for zero points case

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/14506 (open, label `feature: manual grading`, no PR)

## Problem
In the manual-grading **Rubric settings** panel, the **Positive grading / Negative grading**
radio group only sets the rubric's *starting points*:
- Positive grading → start at 0, add points.
- Negative grading → start at the mode's max points, subtract penalties.

When the rubric applies to a points total that is **zero**, both radios encode the *same*
value (0), so the choice is meaningless and the user cannot actually switch between them.
This happens for a question with **auto points only** (`max_manual_points = 0`) when the
"Apply rubric to manual points (keep auto points)" option is selected — the negative-grading
starting value is `max_manual_points = 0`, identical to positive grading's 0.

## Reproduce (instructor)
1. Course with a question that has auto points only (e.g. `autoPoints>0`, no `manualPoints`),
   used in an assessment. (`max_auto_points > 0`, `max_manual_points = 0`.)
2. Instructor → assessment → Manual grading → open an instance question → **Rubric settings**.
3. Select **"Apply rubric to manual points (out of 0, keep auto points)"**.
4. Observe the **Positive grading / Negative grading** radios still shown, with the
   negative option reading "start at 0" — identical to positive. Toggling does nothing
   meaningful.

## Expected vs actual
- **Expected:** when the selected mode's max points are 0, the Positive/Negative grading
  radio group is **hidden** (its only effect — the starting points — can't differ from 0).
  This is the *original* behavior (see root cause).
- **Actual:** the radio group is always rendered; both radios represent the same value (0),
  so the setting is shown but inert.

## Root-cause hypothesis
The Positive/Negative grading radio group in
`apps/prairielearn/src/components/RubricSettings.tsx` (lines ~689–735) is rendered
unconditionally. The **original** EJS implementation wrapped both radios in
`div.js-rubric-max-points-positive` and a client script
(`instructorAssessmentManualGradingInstanceQuestion.js → updateSettingsPointValues()`) set
`node.style.display = points ? '' : 'none'` for those nodes — i.e. **hid the group when the
selected mode's max points were 0**. The conditional visibility was dropped during the
migration to the shared TSX component (issue confirms: "hidden when total rubric points were
zero, but … lost … when this was migrated to TSX"). The relevant "max points" for the
selected mode is `replaceAutoPoints ? assessmentQuestion.max_points : assessmentQuestion.max_manual_points`.

## Ring-0 suspect file
`apps/prairielearn/src/components/RubricSettings.tsx` — the JSX block rendering the
Positive/Negative grading radios (the `<div className="row">` starting ~line 689).

## Layer / control surface
Pure client React component, **server-side rendered** via `hydrateHtml` on the instance
question manual-grading page. So:
- The reactive behavior (hide when you select apply-to-manual-points) is a **browser** concern → Playwright before/after screenshots (visual change → REQUIRED).
- The persisted case (a saved rubric with `replace_auto_points=false` on an auto-only question) renders the hidden/shown state directly in SSR HTML → a **route/render test** (`apps/prairielearn/src/tests/`, cheerio) is the CI regression test (no `.test.tsx`).

## Fix shape (smallest sufficient)
Gate the Positive/Negative grading radio group on the selected mode's max base points being
> 0. When 0, hide the radios (matching original behavior). Keep the hidden `starting_points`
input so the form still submits 0. Red-team: nonzero manual points (radios show), total-points
mode with nonzero max (radios show), max-points mode where max_points=0 (edge), persisted
negative rubric.

## Issue body (verbatim)
```
### Details

Assume a question with no manual points (i.e., auto points only). When setting rubric settings, there is an option to apply the rubrics to manual points, which in this case can be used when the manual grading applies manual bonus points or manual penalties on top of the autograder.

If this option is set, however, the Positive/Negative grading option has no meaning. This option only determines what the starting points for the rubric should be, and they would be zero in both cases. There is no distinction between these cases in the rubric items themselves, since the rubric items can set points as positive or negative.

In the original implementation of rubric settings, the starting points setting was hidden when the total rubric points were zero, but at some point after that this functionality was lost (I don't have the bandwidth right now to bisect where that happened, but I'd guess at some point when this was migrated to TSX or to a shared component). Currently, the setting is always shown, but it's not possible to change the setting since both radio buttons represent the same value.

![Image](https://github.com/user-attachments/assets/5e28b671-54c9-49fb-8237-630cedceada2)

I believe this setting should either be hidden in this case, or replaced with an info box explaining how to proceed.
```
