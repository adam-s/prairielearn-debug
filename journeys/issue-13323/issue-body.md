### Appears resolved on master: Save/discard buttons on rubric don't work as expected

**Upstream issue:** [`PrairieLearn/PrairieLearn#13323`](https://github.com/PrairieLearn/PrairieLearn/issues/13323)

**Summary:** The two reported defects of the manual-grading rubric settings UI — (1) **Save** doing a full page reload that left the rubric collapsed, and (2) **Discard changes** failing to revert an edited text input — are both **already fixed on current `master`**. This is a close-suggestion with empirical proof, not a new fix.

**Affected area:** instructor → manual grading → instance question page → "Rubric settings" panel (`apps/prairielearn/src/components/RubricSettings.tsx`).

---

## What was reported

1. The "Save" button reloads the page with the rubric closed, so it looks like the rubric has vanished.
2. The "Discard" button correctly discards most edits, but if a text input has been edited then the change is not discarded.

(Reported on Safari, 2025-11-09.)

## Why it no longer reproduces

Both halves were fixed by later work, before this issue was triaged:

| Part | Resolving PR | Mechanism |
|---|---|---|
| (1) Save reloads page / rubric vanishes | **#15012** ("Save manual grading rubric settings without full page refresh", merged 2026-05-15) | Save now does an in-place `fetch` and patches the grading/submission panels instead of submitting a form that returns a fresh HTML page. No full reload; the panel stays open. |
| (2) Discard doesn't revert text inputs | **#13008** (rubric editing component rewrite, 2025-11-07) | The detailed-explanation and grader-note `<textarea>`s were **uncontrolled** (the value lived in the element body, `{item.explanation}`), so `onCancel`/Discard reset React state but left the typed DOM text in place. They were converted to **controlled** inputs (`value={item.rubric_item.explanation ?? ''}`), so Discard now reverts them. A code comment in the component documents exactly this: *"…we fixed it by making the textarea uncontrolled… However, this method will not work well with 'Discard changes'."* |

## Empirical proof (Part 2 — Discard reverts text)

Driven through PrairieLearn's own e2e Playwright harness as an instructor: create a rubric item with explanation `original explanation`, **Save**, then edit the explanation to `EDITED — should be discarded` and click **Discard changes**.

After clicking the edited (un-discarded) state, just before clicking Discard:

![edited before clicking discard](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13323/evidence-assets/edited-before-clicking-discard.png)

**Old behavior (bug reproduced)** — textarea reverted to *uncontrolled* in the worktree; after Discard the typed text **remains**:

![BUG — after Discard, text remains](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13323/evidence-assets/BUG-after-discard-text-remains.png)

**Current master (fixed)** — after Discard the textarea **reverts** to `original explanation` and the Save/Discard buttons disable themselves (no dirty state):

![FIXED — after Discard, text reverted](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13323/evidence-assets/FIXED-after-discard-text-reverted.png)

## Regression test (red↔green)

A new e2e test, `apps/prairielearn/src/tests/e2e/manualGradingRubricDiscard.spec.ts`, asserts that Discard reverts an edited explanation textarea:

- **GREEN** on current `master`.
- **RED** when the textarea is toggled back to uncontrolled (`defaultValue={…}` with no `value=` prop) — the exact pre-#13008 shape. Observed failure:
  ```
  expect(locator).toHaveValue(expected) failed
  Expected: "original explanation"
  Received: "EDITED — should be discarded"
  locator resolved to <textarea …>original explanation</textarea>  (body), DOM value still "EDITED…"
  ```
  This pins the mechanism precisely: the uncontrolled textarea keeps the typed DOM value through a state-only reset.

Part (1) is already covered by the e2e test PR #15012 added (`manualGradingRubric.spec.ts`), which asserts no full page reload via a `data-e2e-no-reload` body marker that survives Save — it passes on master.

**Environment:** reproduced/verified on `master` @ `e21c3f14` (current upstream), instructor persona, Chromium via the e2e harness.

**Suggested action:** close as resolved (fixed by #13008 and #15012). The new Discard e2e test could be adopted to lock part (2) against regression — it currently has no dedicated coverage.

---

*Filed from a fork as a close-suggestion with empirical proof; not cross-posted upstream.*
