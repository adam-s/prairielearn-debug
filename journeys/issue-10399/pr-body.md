# Description

**What this fixes:** A rubric item's `(i)` explanation popover no longer stays open and floating after a student collapses the "Feedback from the Course Staff" panel that contains it.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10399/evidence-assets/02-before-orphaned-popover-after-collapse.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10399/evidence-assets/03-after-fix-popover-dismissed-on-collapse.jpg) |
| *Panel collapsed ("Show"), but the explanation popover is left floating with no anchor.* | *Collapsing the panel now also dismisses its popover.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#10399`](https://github.com/PrairieLearn/PrairieLearn/issues/10399)

**Root cause:** The global popover behavior `apps/prairielearn/assets/scripts/behaviors/popover.ts` closes open popovers on Escape, an outside-`body` click, and on `show.bs.popover` (a new popover opening), but it has no handler for Bootstrap's `hide.bs.collapse`. When a collapsible hides (e.g. the feedback panel built in `SubmissionPanel.tsx`, whose body contains the rubric item `(i)` trigger), Bootstrap hides the trigger but leaves the popover element — which Bootstrap appends to `<body>` — in place, so nothing dismisses it.

**The change (before → after):**

```ts
// before — popovers are closed on escape / outside-click / new-popover only;
// collapsing a panel that contains a popover trigger leaves the popover floating.

// after — also close any open popover whose trigger lives inside a collapsing container:
document.addEventListener('hide.bs.collapse', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  target.querySelectorAll<HTMLElement>('[data-bs-toggle="popover"]').forEach((trigger) => {
    window.bootstrap.Popover.getInstance(trigger)?.hide();
  });
});
```

**Why this is correct:**
- A popover is positioned relative to its trigger; once the trigger is hidden by a collapse, the popover has no anchor and should not remain on screen. Hiding it on `hide.bs.collapse` restores the invariant "a popover is visible only while its trigger is."
- It calls Bootstrap's own `Popover#hide()`, so it reuses the existing teardown path (`hide.bs.popover` fires, the popover is removed from the tracked `openPopovers` set and its focus trap is released) — no new state to keep in sync.

**Regression check (blast radius):**
- **Changed symbol:** a new `hide.bs.collapse` listener on `document` in `behaviors/popover.ts`. It runs only when a collapsible hides, and acts only on `[data-bs-toggle="popover"]` triggers **inside** that specific collapsing element (`event.target`). It hides popovers (never disposes them), so re-expanding and re-opening works normally.
- **Unchanged behavior:** popovers whose trigger is **not** inside a collapsing container are untouched — collapsing one panel does not affect popovers in sibling panels (the student feedback panel and the submitted-answer panel are independent collapsibles). Verified by an e2e test that opens the feedback popover, collapses the *submitted-answer* panel, and asserts the feedback popover stays open.
- **Not touched:** the existing escape / outside-click / `show.bs.popover` close paths and the `openPopovers` bookkeeping are unchanged; this only adds a new trigger for the same `hide()` call. `collapsible-card.ts` (the other global `*.bs.collapse` listener) is independent and unaffected.
- **Red-team (siblings in the same class):** repeated collapse → expand → re-open cycles (the popover re-opens and re-dismisses correctly each time); multiple collapsibles on one page (cross-panel isolation holds). None re-create the failure.

**Alternatives considered:**
- Adding `data-bs-dismiss="popover"`-style wiring or a per-trigger listener in `SubmissionPanel.tsx` — rejected: this is a general popover-in-collapsible concern, not specific to the rubric panel, so the global behavior file is the single correct place (mirrors how `collapsible-card.ts` already handles `*.bs.collapse` globally).
- Hiding popovers on `hidden.bs.collapse` (after the animation) instead of `hide.bs.collapse` (at its start) — rejected: dismissing as the collapse begins avoids the popover lingering during the ~350 ms animation.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** As a student, open a manually-graded question whose applied rubric item has an explanation, click the `(i)` popover, then click "Hide" on the feedback panel. The popover stays floating (`.popover` remains in the DOM after the panel body is hidden).

**Regression test added:** `apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts` — "rubric item explanation popover is dismissed when the student collapses the feedback panel". It builds a rubric item with an explanation, applies it, views as the student, opens the popover, collapses the panel, and asserts `.popover` has count 0. Verified **red on the base** (the orphaned popover keeps `.popover` count at 1) and **green with this change**.

**Neighbors:** existing `manualGradingRubric.spec.ts` ("submission panel updates after rubric settings change") and the full `manualGrading.test.ts` (150 tests, including the rubric-explanation `data-bs-content` rendering checks) still pass.

**Manual verification:** the before/after screenshots above are from a real rendered run (student persona, Chromium); the after-fix capture shows the panel collapsed with no orphaned popover, plus a cross-panel-isolation capture confirming an unrelated panel's collapse leaves other popovers open.
