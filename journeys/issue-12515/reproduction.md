# issue-12515: Instructor question view README hide persistence

Source: https://github.com/PrairieLearn/PrairieLearn/issues/12515 (open, 0 comments, no PR)

## Problem
In the instructor question preview, the README panel is always rendered expanded. If
you collapse (hide) it and then load a new variant or reload the page, the README is
expanded again — the hidden state does not persist.

## Reproduce
1. As instructor, open a question preview that has a `README.md`
   (e.g. exampleCourse `demoCalculation` → `/pl/course_instance/1/instructor/question/<id>/preview`).
2. Click the README card's collapse toggle (chevron) to hide the README body.
3. Click "New variant" (or reload the page).
4. Observe: the README is expanded again.

## Expected vs Actual
- Expected: once collapsed, the README stays collapsed across variant/page reloads
  (per-question), until the instructor expands it again.
- Actual: every page/variant load renders the README expanded, discarding the choice.

## Root-cause hypothesis
Frontend / client-side persistence (no localStorage).

The README card body is server-rendered with `class="show"` and the toggle button with
`aria-expanded="true"` hard-coded on every render (`instructorQuestionPreview.html.tsx`,
lines ~115–144). The only client behavior tied to it, `collapsible-card.ts`, listens to
Bootstrap `show.bs.collapse` / `hidden.bs.collapse` events but only toggles a header
border class — it never reads or writes any persistent state. So collapsing the card has
no effect that survives a reload.

Ring-0 suspect file(s) for trace injection:
- `apps/prairielearn/assets/scripts/behaviors/collapsible-card.ts` (collapse-event behavior; no persistence)
- `apps/prairielearn/src/pages/instructorQuestionPreview/instructorQuestionPreview.html.tsx` (hard-coded `show` / `aria-expanded="true"`)

## Sibling idiom to mirror (established in this same file)
`instructorQuestionPreview.html.tsx` line ~90 already persists per-question UI state via
`CalculatorDrawer({ storageKey: 'calculator-preview-${resLocals.question.id}' })`. The
component emits `data-storage-key="${storageKey}"` and the client (`calculatorClient.ts`)
reads it and persists `isOpen` in `localStorage`. The fix mirrors this exactly: give the
README card a per-question `data-storage-key` and persist/restore its collapsed state in
`collapsible-card.ts`.

## Issue body
```
### Details

In the instructor question view, when you load a new variant the README is expanded
again even if it was previously hidden. Consider using local storage to make the
visibility toggle of the question persistent across page reloads.
```
