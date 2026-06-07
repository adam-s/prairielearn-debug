# Fix summary — issue-10399

**Upstream issue:** https://github.com/PrairieLearn/PrairieLearn/issues/10399 (OPEN, no fixing PR — not a double-up)
**Branch base:** `e21c3f14` (current `origin/master`)

## Bug
On a student's view of a manually-graded question, a rubric item's `(i)` explanation popover
remains open and floating after the student collapses the "Feedback from the Course Staff" panel
that contains it. The popover is anchored to a trigger that is now hidden, leaving it orphaned.

## Root cause (one sentence)
The global popover behavior (`apps/prairielearn/assets/scripts/behaviors/popover.ts`) closes open
popovers on Escape / outside-click / new-popover but has no `hide.bs.collapse` handler, so when a
collapsible hides, Bootstrap hides the trigger while leaving the `<body>`-appended popover element
in place.

## Fix (smallest sufficient)
Add a `document`-level `hide.bs.collapse` listener that hides any open popover whose trigger lives
inside the collapsing container — 14 lines, mirroring the existing global `*.bs.collapse` idiom in
`behaviors/collapsible-card.ts` and reusing Bootstrap's own `Popover#hide()` (so the existing
`openPopovers`/focus-trap teardown runs; no new state).

Files changed:
- `apps/prairielearn/assets/scripts/behaviors/popover.ts` (+14) — the fix.
- `apps/prairielearn/src/tests/e2e/manualGradingRubric.spec.ts` (+108) — regression test.

## Empirical proof
- **Repro (before):** harness scenario failed — after collapsing the panel, `.popover` count = 1.
  Screenshot `screenshots/04-after-collapse.jpg` shows the popover floating, header reads "Show".
- **After fix:** scenario passed — `.popover` count = 0 after collapse.
  Screenshot `screenshots-after-fix/04-after-collapse.jpg` shows a clean collapse.
- **Regression test:** red on the base (fix toggled off in place → `.popover` count 1, assertion
  fails at the `toHaveCount(0)` line), green with the fix.
- **Neighbors:** `manualGradingRubric.spec.ts` existing test green; `manualGrading.test.ts`
  (150 tests, incl. rubric explanation `data-bs-content` rendering) green.
- **Red-team (siblings):** repeated collapse/expand/re-open cycles (popover re-opens & re-dismisses
  each time) and cross-panel isolation (collapsing the submitted-answer panel leaves the feedback
  popover open) — both pass. Screenshots `screenshots-redteam/`.

## Double-up?
No. The upstream issue has no referencing PR (GraphQL timeline empty; `gh pr list` substring hits
are unrelated 2020 dependabot PRs). Solved fresh.

## Harness note (not an instruction change)
The client-side `assets/` directory is NOT in the journey's docker-compose mounts (only
`apps/prairielearn/src` etc. are), and the compiled-assets bundle is baked into the image, so a fix
in `assets/scripts/behaviors/` did not take effect via `run-journey --variant after-fix`. Worked
around by mounting `assets/` via a `docker-compose.override.yml` and force-recreating the container,
then driving the scenario directly. The in-container e2e Playwright run also needed the Chromium
browser + its runtime libs installed (Amazon Linux 2023 → `dnf`, not `apt-get`). See GENERALIZE
candidate in the final report.

## Published (fork-only)
- Fork issue: https://github.com/adam-s/PrairieLearn/issues/98
- Fork PR: https://github.com/adam-s/PrairieLearn/pull/99 (base master ← issue-10399, closes #98)
- Evidence branch: `evidence/issue-10399` on adam-s/PrairieLearn (raw image URLs render inline)
