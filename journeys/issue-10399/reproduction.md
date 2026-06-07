# issue-10399: Rubric popovers remain open when manual grading feedback is collapsed

Source: https://github.com/PrairieLearn/PrairieLearn/issues/10399 (OPEN, filed 2024-08-06, no fixing PR)

## Problem
On a student's view of a manually-graded question, the "Feedback from the Course Staff" panel is
collapsible. Each rubric item with a detailed explanation renders an `(i)` button that opens a
Bootstrap popover. If the student opens that popover and then collapses ("hides") the feedback
panel, the popover stays floating on the page, detached from its now-hidden trigger — an orphaned
popover anchored to nothing.

## Reproduce
1. As an instructor, set up a manually-graded question with a rubric item that has a detailed
   explanation; apply it to a student's submission.
2. View the instance question as that student.
3. Click the `(i)` button next to the rubric item — a popover with the explanation opens.
4. Click the collapse/"hide" button on the "Feedback from the Course Staff" panel header.
5. The feedback body collapses, but the popover remains visible, floating with no anchor.

## Expected vs Actual
- Expected: collapsing the feedback panel dismisses any popover whose trigger lives inside it.
- Actual: the popover stays open/orphaned after the panel collapses.

## Root-cause hypothesis
Frontend (client TS / Bootstrap). The global popover behavior
`apps/prairielearn/assets/scripts/behaviors/popover.ts` tracks open popovers (`openPopovers`) and
closes them on Escape, an outside-`body` click, and when a new popover opens — but it has **no**
handler for the Bootstrap `hide.bs.collapse` event. When a collapsible container hides, Bootstrap
sets the trigger to `display:none` but leaves the popover element (appended to `<body>`) in place.
Nothing closes it, so it floats.

Ring-0 suspect file: `apps/prairielearn/assets/scripts/behaviors/popover.ts`
Supporting render: `apps/prairielearn/src/components/SubmissionPanel.tsx`
  - feedback collapse: `data-bs-toggle="collapse"` → `#submission-feedback-<id>-body` (~line 132)
  - rubric `(i)` popover: `RubricItem()` `data-bs-toggle="popover"` (~line 539), rendered *inside*
    that collapsible body.

The existing idiom for "react to a collapse hiding" already lives in the codebase
(`behaviors/collapsible-card.ts` listens for `show/hidden.bs.collapse` globally), so the fix mirrors
an established pattern rather than inventing one.

## Layer / control surface
Client-side DOM + Bootstrap event seam (no SQL, no Python). Empirical proof = before/after
screenshots of the rendered student page (orphaned popover vs cleanly dismissed). Trace via
console-instrumented ring-0 listeners in `popover.ts`.

## Issue body (original)
```
Steps to reproduce:

- Start an assessment and make a submission as a student
- As an instructor, open the instance question in manual grading mode
- Add a rubric item with a detailed explanation
- Apply the rubric item to the student's question and submit it
- View the instance question as a student
- Click the `(i)` next to the rubric item
- Click "hide" on the panel header

![Screenshot 2024-08-06 at 11 39 52](https://github.com/user-attachments/assets/269d4f74-8834-4a68-8b34-595305b80f02)
```
