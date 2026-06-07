# Description

**What this fixes:** In the manual-grading rubric editor's empty-items state, the misleading **"Disable rubric"** link (which implied a reversible toggle but soft-deleted the rubric immediately, with no confirmation) is renamed to **"Delete rubric"** and routed through the same confirmation dialog the sibling footer button already uses.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-11411/evidence-assets/before-disable-rubric.png) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-11411/evidence-assets/after-delete-rubric.png) |
| *"…or **Disable rubric** to switch back…" — reversible-sounding, removes the rubric with no confirmation* | *"…or **Delete rubric** (red) to switch back…" — honest wording, matches the destructive effect* |

Clicking the renamed link now opens the existing confirmation dialog instead of silently removing the rubric:

![confirm](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-11411/evidence-assets/after-delete-rubric-confirm.png)

*"Delete rubric? … This action cannot be undone." — Cancel keeps the rubric attached.*

**Upstream issue:** [`PrairieLearn/PrairieLearn#11411`](https://github.com/PrairieLearn/PrairieLearn/issues/11411)

**Root cause:** The same destructive server action (`use_rubric=false`, which clears `manual_rubric_id` in `apps/prairielearn/src/lib/manualGrading.ts` → `updateAssessmentQuestionRubric`) is exposed through **two** affordances in `apps/prairielearn/src/components/RubricSettings.tsx`. The footer "Delete rubric" button was already hardened (honest label + confirmation modal), but the **empty-items** affordance was left with the original reversible-sounding "Disable rubric" verb and a direct, unconfirmed `submitSettings(false)` call.

**The change (before → after):** `RubricSettings.tsx`, empty-items affordance:

```tsx
// before — misleading verb; soft-deletes immediately, no confirmation
<button className="btn btn-link p-0 align-baseline text-decoration-none"
        onClick={() => submitSettings(false)}>
  Disable rubric
</button>

// after — honest verb (destructive red); reuses the SAME confirmation modal
<button className="btn btn-link p-0 align-baseline text-decoration-none text-danger"
        onClick={() => setShowDeleteConfirmModal(true)}>
  Delete rubric
</button>
```

**Why this is correct:**
- The action is a non-reversible removal (it nulls `manual_rubric_id`), so "Delete" is the truthful verb and "Disable" (implying a reversible toggle) is not — this is exactly what the issue asks for.
- It unifies both removal affordances on a **single source of truth**: both now call `setShowDeleteConfirmModal(true)` → the one confirm modal → `submitSettings(false)`. The destructive call is no longer reachable without confirmation.
- It reuses the pattern already shipping in this component, so behavior and styling stay consistent (no new UX invented).

**Regression check (blast radius):**
- **Changed symbol(s):** only the empty-items affordance's `onClick` (now `setShowDeleteConfirmModal(true)`) and its label/class. `setShowDeleteConfirmModal` and the `<Modal>` it drives already exist (used by the footer "Delete rubric" button); the modal is rendered under the same `hasCourseInstancePermissionEdit` gate the empty-items link requires, so it is always present when the link is clickable. `submitSettings(false)` is unchanged and still invoked by the modal's confirm button.
- **Unchanged behavior:** the footer "Delete rubric" button, rubric create/save (`submitSettings(true)`), import/export, and all server logic in `updateAssessmentQuestionRubric` are untouched — covered by `manualGrading.test.ts` (150 tests, all green) and `manualGradingRubric.spec.ts` (green).
- **Not touched:** the server handler and DB behavior are intentional and shared; the bug was purely the UI wording/flow, so no server change is warranted.
- **Red-team (siblings in the same class):** Cancel path → dialog closes, rubric stays attached (asserted). `wasUsingRubric === false` → neither removal affordance renders (nothing to delete) — correct, unaffected.

**Alternatives considered:**
- *Make it a truly reversible enable/disable toggle* (issue option a) — a larger feature (persist a disabled rubric and a re-enable path) and a behavior change, not a smallest-sufficient fix; the issue explicitly accepts option (b), making the destructive effect clear. Honest wording + confirmation delivers that with a 3-line change.
- *A bespoke confirmation just for the empty-items link* — would duplicate the existing modal; reusing it keeps one source of truth.
- The original issue noted "bootstrap does not support invoking a modal from inside another modal." That constraint no longer applies: the rubric editor was since refactored from a modal into an **inline collapsible card**, and the footer "Delete rubric" already opens a `<Modal>` from inside it — this PR reuses that working pattern.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** Follow the steps in the linked issue to reach the rubric editor's empty-items state; it renders *"…or **Disable rubric** to switch back to manual grade input."* and clicking it removes the rubric immediately with no confirmation.

**Regression test added:** `apps/prairielearn/src/tests/e2e/manualGradingRubricDisable.spec.ts` — drives a student submission, creates a rubric, deletes the only item to reach the empty-items state, then asserts the affordance (a) is not labeled "Disable rubric", (b) offers an honest "Delete rubric" action, (c) opens the confirmation dialog ("This action cannot be undone") rather than removing immediately, and (d) Cancel keeps the rubric. It is **red on the base branch** (`Received string: "…or Disable rubric to switch back…"`) and **green with this change**.

**Neighbors:** `apps/prairielearn/src/tests/manualGrading.test.ts` (150 tests) and the existing `apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts` still pass.

**Manual verification:** Instructor view, the manual-grading instance-question page → Rubric settings → delete the last rubric item; see the before/after and confirmation dialog above.
