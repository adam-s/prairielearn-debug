# Description

**What this fixes:** On the instructor question preview, hiding (collapsing) the README now persists across page reloads and new variants, instead of re-expanding every time.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-12515/evidence-assets/02-before-reload-reexpands.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-12515/evidence-assets/03-after-reload-stays-hidden.jpg) |
| *README was collapsed, then the page reloaded (new variant) — it re-expands, losing the choice.* | *Same flow with the fix — the README stays collapsed (button shows "Show"), surviving the reload.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#12515`](https://github.com/PrairieLearn/PrairieLearn/issues/12515)

**Root cause:** The README card is server-rendered always-expanded — the body (`#readme-card-body`) has `class="show"` and the toggle has `aria-expanded="true"` on every render (`instructorQuestionPreview.html.tsx`) — and the `collapsible-card` behavior only toggled a header border on Bootstrap collapse events; nothing persisted or restored the collapse state. So a collapse never survived a reload.

**The change (before → after):**

```ts
// before — collapsible-card.ts only reacted to collapse events; no persistence.
document.addEventListener('hidden.bs.collapse', (e) => {
  maybeToggleCard(e.target as HTMLElement, false); // toggles a header border only
});

// after — cards that opt in via `data-storage-key` persist + restore collapse state.
//  • on show/hidden: localStorage.setItem(key, collapsed ? '1' : '0')
//  • onDocumentReady: if stored collapsed, set the exact DOM Bootstrap produces
//    for a collapsed card (body: -show +collapse; toggle: +collapsed,
//    aria-expanded="false"; header: +border-bottom-0) — no animation, no flash.

// instructorQuestionPreview.html.tsx — opt the README card in, keyed per question:
<div class="card mb-3 js-readme-card overflow-hidden"
     data-storage-key="readme-collapsed-${resLocals.question.id}">
```

This mirrors the per-question persistence already used on this page by the calculator drawer (`CalculatorDrawer({ storageKey: 'calculator-preview-${question.id}' })` → a `data-storage-key` the client reads into localStorage), so the codebase keeps one idiom for "persist a per-question UI toggle".

**Why this is correct:**
- The README's expanded/collapsed state is genuine per-instructor, per-question UI preference — localStorage is the right home (the issue explicitly suggests it), and a per-`question.id` key keeps questions independent.
- Restore writes the *exact* collapsed DOM Bootstrap itself produces (verified live), so Bootstrap stays consistent on the first subsequent toggle, and the "Hide"/"Show" label + chevron — which are CSS-driven off the `.collapsed` class — follow automatically with no extra code.

**Regression check (blast radius):**
- **Changed symbols:** `collapsible-card.ts` now also calls `persistCollapsedState` (on the existing `show`/`hidden` handlers) and runs `restoreCollapsedState` on load. Both are **gated on `.card[data-storage-key]`**, so they are no-ops for every collapsible card that doesn't opt in.
- **Unchanged behavior:** existing collapsible cards — submission panels (`SubmissionPanel.tsx`, `QuestionContainer.tsx`), rubric settings (`RubricSettings.tsx`) — carry no `data-storage-key`, so their server-set defaults are untouched. Covered green by `instructorQuestions.test.ts` (214) and `sharedQuestionPreview.test.ts` (769).
- **Not touched:** the README "Expand/Collapse" *overflow* control (`reveal-fade` / `js-expand-button-container`, handled in `question.ts`) is a separate widget (truncation of long content, not hide/show) and is left alone.
- **Red-team (siblings in the same class):** show-again persists (expand → reload → stays expanded; not a one-way trap); two questions stay independent (keys `readme-collapsed-92` vs `readme-collapsed-185`); label + chevron stay in sync after restore; cards without the attribute are unaffected; localStorage-unavailable (private mode/quota) is caught and degrades to the current always-expanded behavior.

**Alternatives considered:**
- Persist server-side (per-user/per-question DB column) — heavier (migration + write path) for a transient view preference; localStorage matches the issue's suggestion and the existing calculator-drawer precedent.
- Drive restore via Bootstrap's `Collapse` API instead of setting classes — would animate the collapse on every load (visible flash); setting the end-state classes is instant and matches Bootstrap's own collapsed DOM.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** instructor → open a question preview with a README (e.g. exampleCourse `demo/randomPlot`) → collapse the README → reload / new variant → it re-expands.

**Regression test added:** `apps/prairielearn/src/tests/instructorQuestions.test.ts` → `README hide-state persistence` — asserts the README card exposes a per-question `data-storage-key` (the persistence hook the client uses). Fails on the base branch (attribute absent), passes with this change.

**Neighbors:** `instructorQuestions.test.ts` (214) and `sharedQuestionPreview.test.ts` (769) — the question-preview render path — stay green; `accessibility/index.test.ts` passes (the new attribute adds no visible content or ARIA change).

**Manual verification:** as an instructor, open a README-bearing question's preview, hide the README, then click "New variant" — it stays hidden; click "Show" then "New variant" — it stays shown; a different question is unaffected. (See the before/after above.)
