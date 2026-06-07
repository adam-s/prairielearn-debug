# Description

**What this fixes:** a long, unbreakable test name in an external-grader result card now wraps inside the card instead of overflowing past its right border.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2421/evidence-assets/evidence-before.png) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-2421/evidence-assets/evidence-after.png) |
| *Long token runs straight through and past the card's right border (red = container edge).* | *Same token wraps onto two lines, fully inside the card; chevron stays put.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#2421`](https://github.com/PrairieLearn/PrairieLearn/issues/2421)

**Root cause:** the test-name title is a Bootstrap **flex item** whose default `min-width: auto` stops it from shrinking below the long word's min-content width (`pl-external-grader-results.mustache:76`, inside `.card-title.d-flex` inside `button.card-header.d-flex`). Because the flex item can't be forced narrower than the word, `overflow-wrap: break-word` (already inherited from Bootstrap's `.card`) never fires, and the word overflows the card border. Measured in the running app on the overflowing title: `min-width: auto`, `overflow-wrap: break-word` *already present*, yet `scrollWidth (997) == clientWidth (997) > card width (756)`. So the long-standing suggestion to "add `overflow-wrap`" is insufficient — it was already there; the missing piece is `min-width: 0`.

**The change (before → after):**

```diff
  <!-- pl-external-grader-results.mustache -->
- <span>{{name}}</span>
+ <span class="test-name">{{name}}</span>
```
```diff
  /* pl-external-grader-results.css */
  .pl-external-grader-results .card-title {
    font-weight: 700;
+   min-width: 0;            /* let the title flex item shrink below min-content */
  }
+ .pl-external-grader-results .card-title .test-name {
+   min-width: 0;            /* the name is itself a flex item — let it shrink too */
+   overflow-wrap: break-word;
+ }
```

**Why this is correct:**
- The bug is the flexbox min-content trap, not a missing `overflow-wrap`. `min-width: 0` on both flex levels (the `.card-title` and the name span) lets the item shrink so the inherited `overflow-wrap: break-word` can finally break the word. Empirically: `min-width: 0` on the title alone clears the *card* overflow but the word still escapes the inner span (`scrollWidth 991 > clientWidth 694`); on **both**, it wraps cleanly (`694 == 694`).
- Scoped to `.pl-external-grader-results` in the element's own stylesheet — exactly the "narrowly-scoped rule, case-by-case selector" the issue thread asked for (no global `overflow-wrap`).

**Regression check (blast radius):**
- **Changed:** the element's CSS (two scoped rules) + one class (`test-name`) on the name span in its template. No `info.json`/dependency change, no route/query/grading/logic touched.
- **Unchanged behavior:** short/normal test names render identically (verified — pixel-identical cards). `pre`/`code` output & message blocks are untouched: the selectors are scoped to `.card-title`, and no `pre` lives there.
- **Not touched:** the collapse body, score header, format-error alerts, images — none are flex items with this trap.
- **Red-team (siblings in the same class), all hold:** `show_points: false` (no icon/badge, name span is the sole flex child) wraps with no overflow at 760px and 320px; a long URL as the name wraps with no overflow at 760px and 300px; short names never overflow.

**Alternatives considered:**
- *Global `overflow-wrap: break-word`* (the original 2020 idea) — rejected: it's both too broad (the thread itself worried about side effects elsewhere) **and** insufficient here (it's already present via Bootstrap's `.card`; the real blocker is `min-width: auto`).
- *`text-break` utility on the span only* — insufficient alone: without `min-width: 0` on the flex items the word still can't be forced to wrap.
- *Inline `style="min-width:0"`* — works, but a scoped rule in the element's stylesheet is cleaner and matches the maintainers' stated preference.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via a PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** render `pl-external-grader-results` with a test whose `name` is a long unbroken token; the title overflows the card's right border (before screenshot above; measured `scrollWidth 1062 > card 756`, overflows card = true).

**Regression test added:** `apps/prairielearn/elements/pl-external-grader-results/pl-external-grader-results_test.py` — asserts the long name renders inside a `.card-title .test-name` wrap span. **Fails on the base branch** (0 such spans), **passes with this change** (1). Run it: `uv run pytest apps/prairielearn/elements/pl-external-grader-results/pl-external-grader-results_test.py`.

**Neighbors:** the full Python element test suite (790 tests) passes with the change.

**Manual verification:** open a graded external-grader submission with a long test name; the name wraps inside the card (after screenshot above).
