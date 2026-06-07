# Description

**What this fixes:** in OS dark mode, the formula editor's "contains-highlight"
(the box MathLive draws around the field holding the cursor) turned dark grey and
became illegible. This forces it back to the light value so the editor stays
readable on PrairieLearn's light theme.

| Before — dark mode, cursor in a fraction | After — dark mode, same fraction |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14766/evidence-assets/14766-before.png) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14766/evidence-assets/14766-after.png) |
| *`.ML__contains-highlight` background `rgb(82, 86, 91)` — dark on dark math, illegible.* | *Background `rgb(237, 242, 247)` — the light value, legible (identical to light mode).* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#14766`](https://github.com/PrairieLearn/PrairieLearn/issues/14766)
· **MathLive root cause:** [arnog/mathlive#2999](https://github.com/arnog/mathlive/issues/2999)

**Root cause:** MathLive renders in a **shadow DOM** and ships its own
`@media (prefers-color-scheme: dark)` rules that set
`--contains-highlight-background-color` dark on `:host`. PrairieLearn forces a
light UI but didn't override that variable, so the math-field followed the system
preference. CSS custom properties inherit **through** the shadow boundary, so the
variable can be overridden from PrairieLearn's element CSS — but it needs
`!important` to beat MathLive's `:host` rule (a higher specificity than a plain
`math-field` selector).

**The change (before → after):**

```css
/* pl-symbolic-input.css */
@media (prefers-color-scheme: dark) {
  math-field {
    --contains-highlight-background-color: #edf2f7 !important;
  }
}
```

**Why this is correct:**
- `#edf2f7` = `rgb(237, 242, 247)` is exactly the value MathLive uses for this box
  in light mode, so dark mode now matches light mode (verified by measuring both).
- Scoped to `@media (prefers-color-scheme: dark)`, so **light mode is untouched**.
- It only sets one CSS custom property; no markup, JS, or grading logic changes.

**Empirical before/after (measured, headless Chromium, `colorScheme: 'dark'`):**

| | `.ML__contains-highlight` background — before | after |
| --- | --- | --- |
| dark mode | `rgb(82, 86, 91)` (dark) | **`rgb(237, 242, 247)`** (light) |
| light mode | `rgb(237, 242, 247)` | `rgb(237, 242, 247)` (unchanged) |

**Regression check (blast radius):**
- **Changed:** one CSS custom property in `pl-symbolic-input.css`, inside a
  dark-mode media query. No JS/markup/Python. Server rendering and grading are
  unaffected.
- **Element tests:** `pl-symbolic-input_test.py` — **56 passed**.
- **Red-team:** light mode is unchanged (same media query gating); the override
  targets only `--contains-highlight-background-color` (the reported box), leaving
  MathLive's other styling intact.

- [x] I have disclosed the level of AI assistance used: **majority of
  implementation** — reproduced (emulated dark mode), measured, fixed, and
  re-rendered with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Manual verification:** the before/after above are real renders of the
`element/symbolicInput` formula editor in emulated dark mode, with a fraction
created so the cursor sits in a sub-field. The contains-highlight background goes
from `rgb(82, 86, 91)` (illegible) to `rgb(237, 242, 247)` (legible); light mode is
unchanged.

**Automated:** `pl-symbolic-input_test.py` (56 tests) passes. (The change is
CSS-only and dark-mode-scoped, so it has no server-side/test surface beyond the
element rendering verified above.)
