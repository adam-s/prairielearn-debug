# issue-13323 — fix summary (ALREADY RESOLVED on master)

**Issue:** [PrairieLearn/PrairieLearn#13323](https://github.com/PrairieLearn/PrairieLearn/issues/13323) — "Save/discard buttons on rubric don't work as expected".

**Outcome:** ALREADY-RESOLVED on current upstream `master` (@ e21c3f14). Close-suggestion fork issue filed with empirical proof. No PR (nothing to fix).

## Root cause (both halves) and where they were fixed
- **(1) Save reloads page, rubric vanishes** — Save used to submit a form that returned a fresh HTML page (full reload); the panel defaults collapsed. Fixed by PR **#15012** (in-place `fetch` + panel patch, no reload). Covered by the e2e test #15012 added (`manualGradingRubric.spec.ts`, `data-e2e-no-reload` marker).
- **(2) Discard doesn't revert text inputs** — the explanation / grader-note `<textarea>`s were **uncontrolled** (value in element body), so `onCancel`/Discard reset React state but left the typed DOM text. Fixed by PR **#13008** (textareas converted to controlled `value={…}`). A comment in `RubricSettings.tsx` documents this exact trade-off.

Suspect file: `apps/prairielearn/src/components/RubricSettings.tsx` — byte-identical to base in the worktree (the fix is already present).

## Empirical proof
- New e2e regression test for (2): `apps/prairielearn/src/tests/e2e/manualGradingRubricDiscard.spec.ts`.
  - GREEN on master.
  - RED via in-place toggle (textarea → uncontrolled `defaultValue`): `Expected "original explanation" / Received "EDITED — should be discarded"`.
- Before/after rubric-panel screenshots (instructor, real rendered run):
  - `screenshots/before/discard-02-after-discard.png` (BUG: text remains after Discard)
  - `screenshots/after/discard-02-after-discard.png` (FIXED: text reverted, buttons disabled)
- Issue (1): existing `manualGradingRubric.spec.ts` passes on master (no full reload).

## Neighbor triage
- `manualGradingRubric.spec.ts` (sibling): flaked once when run back-to-back without a DB reset (shared in-process server + graded-IQ state collision); **PASSED on isolated re-run**. Environmental, not a regression. My change adds a new file only; the component is unchanged.

## Red-team siblings
- grader-note textarea (line 1263) and description text input (line 1233): also controlled and tracked by `rubricItemEquals`/`isDirty` → revert on Discard.
- Save with no changes: Save/Discard disabled when `!isDirty`.
- After Discard with no remaining changes: buttons disable again (asserted in the test).

## Fork links
See journey return block.
