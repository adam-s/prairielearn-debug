# issue-11411: "Disable rubric" button is misleading

Source (upstream): https://github.com/PrairieLearn/PrairieLearn/issues/11411

## Problem
The manual-grading rubric editor offers an affordance whose label ("Disable rubric")
implies a *reversible* toggle, but clicking it permanently detaches/soft-deletes the
rubric (the next time the editor is opened, the rubric is gone and must be recreated
from scratch). The wording does not match the destructive, non-reversible effect.

## Status on current master (Part I — PARTIALLY resolved)
The issue was filed 2025-02-20 against a single lower-left **"Disable rubric"** button.
Since then the component was refactored (Preact -> React, inline card) and the **main**
destructive control was made honest:

- `RubricSettings.tsx` footer now has a red **"Delete rubric"** button that opens a
  confirmation `<Modal>` ("Delete rubric? ... This action cannot be undone.") before
  calling `submitSettings(false)`. (commit "UX improvements…", later #14983.)

But a **second, residual** affordance still carries the original misleading wording and
**bypasses** that new confirmation:

- In the rubric editor's *empty-items* state (`rubricItems.length === 0 && wasUsingRubric`),
  the table renders: *"This question does not have any rubric items. Add item, or **Disable
  rubric** to switch back to manual grade input."* The **"Disable rubric"** link calls the
  same destructive `submitSettings(false)` **directly, with no confirmation**.

So the exact wording the issue flags ("Disable rubric", implying reversibility) still
ships, on a path that is *less* safe than the sibling the team already hardened.

## Reproduce (empirical — e2e, real page)
1. As a student, submit to a manual-graded question (testCourse `hw9-internalExternalManual`,
   question `manualGrade/codeUpload`).
2. As instructor, open Manual Grading for that instance question; open "Rubric settings".
3. Add a rubric item, Save (rubric now exists -> `wasUsingRubric = true`).
4. Reopen rubric settings; delete the only rubric row (trash icon) so the editor table is
   empty while a saved rubric still exists.
5. The empty-state row appears with the **"Disable rubric"** link -> screenshot (before).

## Expected vs Actual
- Expected: the affordance's wording/flow matches its effect — either a non-destructive
  reversible toggle, or honest "delete" wording gated by the same confirmation as the
  sibling button.
- Actual: "Disable rubric" implies reversibility and soft-deletes immediately with no
  confirmation, inconsistently with the adjacent "Delete rubric" + confirm modal.

## Root-cause hypothesis
Frontend (rendered string + missing confirmation), not server logic. The server behavior
is intentional and shared; the UI exposes it through two affordances that were only
*partially* unified during the May-2026 UX hardening — one was renamed + confirmation-gated,
the empty-state one was left with the old misleading verb and no confirmation.

Ring-0 suspect file: `apps/prairielearn/src/components/RubricSettings.tsx`
  - empty-state link: ~lines 857-869 ("Disable rubric")
  - sibling honest control + confirm modal: ~lines 1043-1081 ("Delete rubric")

Server (confirms soft-delete, intentional, shared — NOT the fix site):
  `apps/prairielearn/src/lib/manualGrading.ts` `updateAssessmentQuestionRubric`:
  `if (!use_rubric) { new_rubric_id = null; }` -> clears `manual_rubric_id` (lines ~332-360).

## Smallest honest fix
Unify the two affordances on the already-hardened, honest idiom: the empty-state link should
open the same confirmation modal and use the same wording as the footer "Delete rubric"
control, instead of saying "Disable rubric" and soft-deleting without confirmation.
Single source of truth for the destructive action.

## Layer
Rendered React component (client). Regression test idiom: Playwright e2e
(`apps/prairielearn/src/tests/e2e/*.spec.ts`) — the empty-state branch is a client-only
render reached by deleting rows, so a server-HTML (cheerio) test cannot reach it.
