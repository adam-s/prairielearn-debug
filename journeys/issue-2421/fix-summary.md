# Fix summary — issue-2421

**Upstream:** https://github.com/PrairieLearn/PrairieLearn/issues/2421 (OPEN since 2020, no PR)

## Problem (plain language)
In an external-grader question's results, a test whose name is a long unbroken string
(a random token like `mKtsiDRJyp…XuCoa`, or a URL) does not wrap — it runs straight past the
right border of its result card. Reporter's screenshot shows it on a "Unit Test" card at
1920×1080. Two maintainers (2020) suspected `overflow-wrap: break-word`, narrowly scoped.

## Root cause (one sentence)
The test-name title is a Bootstrap **flex item** whose default `min-width: auto` refuses to
shrink below the long word's intrinsic (min-content) width, so the word can never be forced
narrow enough to break — the already-present `overflow-wrap: break-word` (inherited from
Bootstrap's `.card`) therefore never fires and the item overflows the card border.

**Key empirical proof** (computed styles on the overflowing title, measured in the running app):
`min-width: auto`, `overflow-wrap: break-word` already present, yet `scrollWidth (997) ==
clientWidth (997) > cardWidth (756)`. The 2020 suggestion (add `overflow-wrap`) was therefore
**insufficient** — `overflow-wrap` was already there; the missing piece is `min-width: 0`.

Suspect file: `apps/prairielearn/elements/pl-external-grader-results/pl-external-grader-results.mustache:76`
(`<span>{{name}}</span>` inside `<div class="card-title … d-flex …">` inside `button.card-header.d-flex`).

## The fix (smallest sufficient, narrowly scoped — exactly what the maintainers asked for)
Scoped to the element's own stylesheet + one markup class. No global rule.

- `pl-external-grader-results.mustache`: tag the name span — `<span class="test-name">{{name}}</span>`.
- `pl-external-grader-results.css`:
  - `.pl-external-grader-results .card-title { min-width: 0; }` — let the title flex item shrink.
  - `.pl-external-grader-results .card-title .test-name { min-width: 0; overflow-wrap: break-word; }`
    — let the name (itself a flex item) shrink so the long word wraps.

`min-width: 0` on **both** flex levels is required: with it on only the title, the word still
escapes the inner span (empirically: `overflowsCard` clears but `scrollWidth 991 > clientWidth
694` — clips internally). On both → `694 == 694`, clean wrap.

## Evidence
- **Before/after screenshots** (the proof): `evidence-before.png` (token crosses the red
  container border) vs `evidence-after.png` (token wraps inside the border). Normal-text cards
  pixel-identical in both.
- **Empirical measurements** (running app, container width 760px):
  - before: long card `scrollWidth 1062 > cardWidth 756`, `overflowsCard: true`.
  - after:  long card `scrollWidth 694 == clientWidth 694`, `overflowsCard: false`.
- **Regression test** `pl-external-grader-results_test.py` (PL Python-element idiom):
  asserts the long name renders in a `.card-title .test-name` wrap span. **Red on base**
  (0 spans), **green with fix** (1 span). 2 tests.

## Red-team (all pass with fix)
- `show_points: false` (no icon/badge; name span is the sole flex child) → wraps, no overflow, at 760px and **320px**.
- Long URL as the test name → wraps, no overflow, at 760px and **300px**.
- Short/normal names → unchanged (no overflow before or after).
- `pre`/`code` output/message blocks → untouched (selector is scoped to `.card-title`, no `pre` lives there).

## Blast radius
CSS rule + one class on a single element. No file added/removed, no dependency/`info.json`
change, no route/query/grading/logic touched. The full **Python element test suite (790
tests)** passes with the fix. Heavy in-container vitest/e2e (assets/accessibility) only check
that the element's style file is fetchable — unaffected (same file, same path, same
`elementStyles` declaration) — and were skipped to avoid OOM on the shared host.

GENERALIZED reflection: see journey notes.
