# issue-14976: Dismiss the "Getting Started" checklist when it is complete

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14976

## Problem
Once an instructor has finished setting up a course, the "Getting Started" checklist
(every task complete) still shows — the SideNav "Getting Started" tab and the checklist
page keep nagging. It should auto-dismiss.

## Reproduce
1. A real (non-example) course with the checklist enabled (`show_getting_started=true`)
   that has questions, a course instance, and an assessment (the "add staff" task is
   optional). exampleCourse satisfies all of these once flipped to non-example.
2. As an instructor, open course admin → Getting Started.
3. Every task is complete, yet the checklist (and its SideNav tab) is still shown.

## Expected vs Actual
- Expected: a completed checklist auto-dismisses (and the tab disappears).
- Actual: it keeps showing until manually dismissed.

## Root-cause hypothesis
server-TS. The GET handler `apps/prairielearn/src/pages/instructorCourseAdminGettingStarted/instructorCourseAdminGettingStarted.ts`
always renders the checklist; nothing dismisses it on completion. `show_getting_started`
gates every entry point, so clearing it on completion hides them all.
Ring-0 suspect file: that controller (+ `lib/getting-started.ts` to honor the optional task).

## Fix
When every NON-optional task is complete (editor, non-example, still enabled), set
`show_getting_started=false` and redirect with a success flash. Mark the "add staff (optional)"
task `optional` so a solo instructor's completed checklist still dismisses.
