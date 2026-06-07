# issue-10523: Fix points/percentage edit popover styling

Source: https://github.com/PrairieLearn/PrairieLearn/issues/10523

## Problem
On the instructor "assessment instance" page, the **Change total points** and
**Change total percentage score** edit popovers render their trailing addon
(`/<max_points>` and `%`) as a bare, unstyled span — no border, no grey
background, no padding — so the trailing info looks broken/detached from the
input. This is a Bootstrap 4 → Bootstrap 5 migration leftover.

## Reproduce
1. As instructor (course-instance editor), have at least one student
   assessment instance for an assessment in the course instance.
2. Open `/pl/course_instance/1/instructor/assessment_instance/<id>`.
3. Click the edit (pencil) button next to **Points** (or next to **Score**).
4. The popover opens with an `<input>` + a trailing span (`/100` or `%`).

## Expected vs Actual
- Expected: the trailing `/<max>` and `%` render as a Bootstrap input-group
  addon — attached to the input with the standard grey background, border, and
  padding (matching the per-question edit popover, `EditQuestionPointsScore`).
- Actual: the trailing text renders as a plain inline span with no input-group
  styling, visually detached and unstyled.

## Root-cause hypothesis
frontend / markup. Both popover forms use the **Bootstrap 4** class
`input-group-addon`, which **does not exist in Bootstrap 5** (renamed to
`input-group-text`). PL is on `bootstrap@^5.3.8`, and `input-group-addon`
appears in *only* this one file, with no CSS shim defining it — so it renders
completely unstyled.

Ring-0 suspect file:
`apps/prairielearn/src/pages/instructorAssessmentInstance/instructorAssessmentInstance.html.tsx`
- `EditTotalPointsForm` (line ~830): `<span class="input-group-addon">/…`
- `EditTotalScorePercForm` (line ~869): `<span class="input-group-addon">%`

Working sibling idiom to mirror (same `/${max}` and `%` trailing text, BS5-correct):
`apps/prairielearn/src/components/EditQuestionPointsScore.tsx` (line ~126):
`<span class="input-group-text">…`

## Issue body
```
Since Bootstrap 5, the points/percentage popovers on the instructor assessment instance page don't display the trailing information correctly:

<img width="299" alt="Screenshot 2024-08-21 at 14 49 57" src="https://github.com/user-attachments/assets/c85db843-cbcf-4770-9214-97f9d41cb9a4">

When fixing this, test compatibility with both BS4 and BS5.
```
