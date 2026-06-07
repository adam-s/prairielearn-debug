# Fix summary — issue-11411: "Disable rubric" button is misleading

**Upstream issue:** https://github.com/PrairieLearn/PrairieLearn/issues/11411 (open, LOW / UX)

## Outcome
FIXED. The residual misleading affordance in the manual-grading rubric editor is
renamed and routed through the existing destructive-action confirmation, unifying it
with the sibling control that was already hardened.

## What the issue reported (and its current state — Part I: partially resolved)
The issue (filed 2025-02-20) flagged a lower-left **"Disable rubric"** button whose
label implies a *reversible* toggle but which actually soft-deletes the rubric
(irreversible data loss; reopening "Rubric" later starts from scratch).

Since then the component was refactored (Preact → React, now an inline card) and the
**main** destructive control was made honest: a red **"Delete rubric"** button that opens
a confirmation modal ("Delete rubric? … This action cannot be undone.") before removing.

But a **second** affordance still carried the original misleading wording **and bypassed
that confirmation**: in the editor's *empty-items* state (`rubricItems.length === 0 &&
wasUsingRubric`), the table rendered
> "This question does not have any rubric items. Add item, or **Disable rubric** to switch
> back to manual grade input."
The "Disable rubric" link called the same destructive `submitSettings(false)` **directly,
with no confirmation** — the exact reversible-sounding wording the issue calls out, on a
path *less* safe than the sibling the team already fixed.

## Root cause
Frontend only. `apps/prairielearn/src/components/RubricSettings.tsx` exposed the same
destructive server action (`use_rubric=false`, which sets `manual_rubric_id = null` in
`apps/prairielearn/src/lib/manualGrading.ts` `updateAssessmentQuestionRubric`, ~lines
332–360) through **two** UI affordances that were only *partially* unified during the
May-2026 UX hardening: the footer button got an honest label + confirmation; the
empty-state link did not.

## The fix (3 lines, `RubricSettings.tsx`, empty-state affordance)
```tsx
// before — misleading verb, soft-deletes immediately with no confirmation
<button className="btn btn-link p-0 align-baseline text-decoration-none"
        onClick={() => submitSettings(false)}>
  Disable rubric
</button>

// after — honest verb (destructive red), routed through the SAME confirmation modal
<button className="btn btn-link p-0 align-baseline text-decoration-none text-danger"
        onClick={() => setShowDeleteConfirmModal(true)}>
  Delete rubric
</button>
```
Now **both** removal affordances (empty-state link + footer button) call
`setShowDeleteConfirmModal(true)` → the single confirm modal → `submitSettings(false)`.
The direct destructive call is no longer reachable without confirmation: single source of
truth for the destructive action. (The modal is rendered under the same
`hasCourseInstancePermissionEdit` gate the empty-state link requires, so it is always
present when the link is clickable.)

Note on the maintainer's concern (jonatanschroeder): "bootstrap does not support invoking a
modal from inside another modal." That no longer applies — the rubric editor was refactored
from a modal into an **inline collapsible card** (`#rubric-editor`), and the footer
"Delete rubric" already opens a `<Modal>` from inside it successfully. The fix reuses that
exact, already-shipping pattern.

## Empirical evidence (before / after — visual change, screenshots REQUIRED)
Captured by the regression e2e spec driving the real manual-grading page (testCourse
`hw9-internalExternalManual` / `manualGrade/codeUpload`):
- `before-disable-rubric.png` — empty-state shows "… or **Disable rubric** to switch back…"
- `after-delete-rubric.png` — empty-state shows "… or **Delete rubric** (red) to switch back…"
- `after-delete-rubric-confirm.png` — clicking it opens **"Delete rubric? … This action
  cannot be undone."** with Cancel / Delete rubric (no silent soft-delete).
(All under `/tmp/prairielearn-debug/issue-11411/screenshots/`.)

## Tests
- **Regression test (PL idiom, red→green):**
  `apps/prairielearn/src/tests/e2e/manualGradingRubricDisable.spec.ts` (+ `.spec.sql`).
  Reaches the empty-state, asserts (a) no "Disable rubric" wording, (b) an honest
  "Delete rubric" action, (c) clicking it opens the confirmation dialog, (d) Cancel keeps
  the rubric. **RED on base** (`Received: "… or Disable rubric to switch back…"`),
  **GREEN with the fix** (`1 passed`).
- **Neighbors:** existing `manualGradingRubric.spec.ts` PASS (alone, 23s); vitest
  `manualGrading.test.ts` **150/150 PASS** (server rubric settings + markup, incl.
  use_rubric=false paths). Prettier + tsc clean on changed files.
- **Parallel note:** running two heavy e2e specs together OOM/crashed the browser in the
  shared, memory-capped container (fixture/`workerPort` timeout, "Page crashed") — purely
  environmental; each spec passes alone. (Matches the harness's memory-cap guidance.)

## Red-team
- Cancel path: dialog closes, rubric stays attached (no destructive call) — asserted green.
- Both affordances now identical (one modal, one server call) — no divergent path.
- No dead code created: `submitSettings(false)` still used by the modal confirm; gating
  (`wasUsingRubric`, `hasCourseInstancePermissionEdit`) unchanged.
- Sibling input `wasUsingRubric === false`: neither affordance renders (nothing to delete) —
  correct, unaffected.

## Double-up
No — no existing upstream PR references the issue (timeline empty; PR search clean).

## GENERALIZE candidate
See journey reflection. Candidate: when a reported UI bug appears already fixed on master,
check for *sibling/duplicate* affordances of the same pattern — a partial fix may have left
one path unhardened. (Tested for generality below.)
