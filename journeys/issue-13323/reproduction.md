# issue-13323: Save/discard buttons on rubric don't work as expected

Source: https://github.com/PrairieLearn/PrairieLearn/issues/13323

## Problem
On the manual-grading rubric settings UI, two button bugs were reported:
1. **Save** reloaded the whole page with the rubric panel collapsed, so the rubric appeared to vanish.
2. **Discard changes** reverted most edits but did **not** revert an edited text input (the
   detailed-explanation / grader-note `<textarea>`s).

## Reproduce (as reported, Safari)
1. As an instructor, open a manual-grading instance question page.
2. Expand "Rubric settings".
3. Edit a value and click **Save** → page does a full reload and the rubric is collapsed (looks gone).
4. Edit an item's explanation/grader-note `<textarea>`, then click **Discard changes** → the
   typed text remains instead of reverting.

## Expected vs Actual
- Expected (1): Save persists in place without a full reload; rubric stays open.
- Actual (1): full page reload, panel collapsed.
- Expected (2): Discard reverts ALL edits, including text inputs.
- Actual (2): text-input edits survive Discard.

## Root-cause hypothesis (frontend / React)
Ring-0 suspect file: `apps/prairielearn/src/components/RubricSettings.tsx`.
- (2) The explanation/grader-note `<textarea>`s were **uncontrolled** — the value lived in the
  element body (`{item.explanation}`) rather than `value={...}`. `onCancel` (Discard) reset React
  state, but an uncontrolled textarea keeps the user's typed DOM value, so the revert was invisible.
- (1) Save submitted a real form POST that returned a fresh HTML page (full reload), and the panel
  defaults to collapsed on load.

## Resolution status: ALREADY RESOLVED on current master
Both halves are fixed on `origin/master` (this journey bases on it).

- **(2)** Fixed in PR #13008 (Nov 7 2025) — the textareas were converted from uncontrolled
  (`{item.explanation}` body) to **controlled** (`value={item.rubric_item.explanation ?? ''}`),
  so `onCancel` now reverts them. A code comment in the file documents the old uncontrolled bug and
  that it "will not work well with Discard changes."
- **(1)** Fixed in PR #15012 (merged May 15 2026, "Save manual grading rubric settings without full
  page refresh") — Save now does an in-place `fetch` and patches the grading/submission panels,
  with no full page reload; the rubric stays open. PR #15012 also added an e2e test
  (`apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts`) that asserts no reload via a
  `data-e2e-no-reload` DOM marker.

Issue #13323 was filed 2025-11-09 — before both fixes landed.

## Proof plan (Part I)
- Behavior test red↔green for (2): new e2e test asserting Discard reverts an edited textarea —
  GREEN on master; force RED by in-place toggle (revert the textarea to uncontrolled).
- Non-reproduction screenshots for both halves from a real rendered instructor run.
- Resolving commits named above.
