# Fix summary — issue-12515: Instructor question README hide persistence

**Upstream:** https://github.com/PrairieLearn/PrairieLearn/issues/12515 (open, 0 comments, **no PR** — not a double-up)

## Symptom
On the instructor question preview, collapsing (hiding) the README panel does not
persist. Loading a new variant or reloading the page re-expands it, discarding the
instructor's choice.

## Root cause
The README card is server-rendered **always expanded**: the body
(`#readme-card-body`) carries `class="show"` and the toggle button carries
`aria-expanded="true"`, hard-coded on every render
(`apps/prairielearn/src/pages/instructorQuestionPreview/instructorQuestionPreview.html.tsx`).
The only client behavior tied to the collapse, `collapsible-card.ts`, listened to
Bootstrap `show.bs.collapse` / `hidden.bs.collapse` events but **only toggled a header
border class** — it never read or wrote any persistent state. So a collapse had no
effect that survived a page/variant load.

Empirical proof (Playwright, exampleCourse `demo/randomPlot`):
- before: collapse README → reload → `#readme-card-body` has `show` again (`Expected:false, Received:true`).
- The button label ("Hide"/"Show") and chevron are CSS-driven off the `.collapsed`
  class (`public/stylesheets/local.css` 244–254), which Bootstrap toggles from the
  collapse state — so restoring the collapse state restores the label/chevron for free.

## Fix (smallest sufficient, mirrors an existing idiom)
Mirror the per-question persistence already used by the calculator drawer in this same
page (`CalculatorDrawer({ storageKey: 'calculator-preview-${question.id}' })` →
`data-storage-key` → client persists in localStorage):

1. **`instructorQuestionPreview.html.tsx`** — add
   `data-storage-key="readme-collapsed-${resLocals.question.id}"` to the README card
   (per-question key → questions are independent).
2. **`collapsible-card.ts`** — for cards that opt in via `data-storage-key`:
   - persist collapsed state to `localStorage` on `show`/`hidden` collapse events;
   - on `onDocumentReady`, restore the persisted state by setting the **exact** DOM
     Bootstrap produces for a collapsed card (body loses `show` / gains `collapse`;
     toggle gains `collapsed` + `aria-expanded="false"`; header gets `border-bottom-0`).
     No animation, no flash; Bootstrap reads this state on the first toggle.

Persistence is **opt-in** (only cards with `data-storage-key`), so existing collapsible
cards (submission panels, rubric settings, etc.) are unaffected — bounded blast radius.
localStorage access is wrapped in try/catch (private mode/quota) → degrades to current
always-expanded behavior. No DB query change → no perf audit needed.

Diff: 3 files, +77/-1.
- `apps/prairielearn/assets/scripts/behaviors/collapsible-card.ts` (+52)
- `apps/prairielearn/src/pages/instructorQuestionPreview/instructorQuestionPreview.html.tsx` (+4/-1)
- `apps/prairielearn/src/tests/instructorQuestions.test.ts` (+21, regression test)

## Verification
**Harness (our evidence) — Playwright before/after on `demo/randomPlot`:**
- before-fix: collapse → reload (new variant) → README re-expands. (screenshot)
- after-fix: collapse → reload (new variant) → README **stays collapsed**, label "Show",
  chevron rotated. (screenshot)

**Red-team (all clean):**
- Show-again persists (expand → reload → stays expanded; key flips `1`→`0`). Not a one-way trap.
- Two questions independent (collapse Q1 leaves Q2 default; both persist own state under
  `readme-collapsed-92` / `readme-collapsed-185`).
- Label + chevron stay in sync with restored state (CSS off `.collapsed`).
- Cards without `data-storage-key` unaffected (only the README card opts in on the page).
- localStorage unavailable → try/catch → safe fallback to current behavior.

**Their tests (maintainer-trusted) — `run-pl-tests.sh`, warm container:**
- Regression test `instructorQuestions.test.ts > README hide-state persistence` —
  **red on base** (no `data-storage-key`, attr `undefined`) → **green with fix**.
- Neighbors all green: `instructorQuestions.test.ts` (214), `sharedQuestionPreview.test.ts`
  (769), `accessibility/index.test.ts` (1, with raised hookTimeout — the 20s default
  timed out on setup-sync under the memory cap; environmental, not the change).
- Prettier clean on all three files.

## Outcome
FIXED. Fork-only issue + PR published (see journey return). No upstream interaction.
