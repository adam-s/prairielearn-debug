# Description

**What this fixes:** `pl-string-input` / `pl-symbolic-input` labels that mix inline math with a
literal space (e.g. `label="$L$ is "`) no longer eat the space — they render `L is`, not `Lis`.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-4371/evidence-assets/before-fix.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-4371/evidence-assets/after-fix.jpg) |
| *Math labels collapse the space: `Lis` (gap to "is" = 0 px). Plain-text control row `L is` is fine.* | *Math labels keep the space: `L is` (gap = 4.19 px). Plain row unchanged.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#4371`](https://github.com/PrairieLearn/PrairieLearn/issues/4371)
closes #43

**Root cause:** The label is rendered into `<span class="input-group-text" id="...-label">` in
`pl-string-input.mustache` / `pl-symbolic-input.mustache`. Bootstrap 5.3's `.input-group-text`
sets `white-space: nowrap`, and MathJax typesets `$L$` into a **block-level** `mjx-container`;
under `nowrap` the literal whitespace in the following text run collapses against that block edge,
so the gap renders as 0 px.

**The change (before → after):**

```css
/* before — no rule; the label inherits Bootstrap's `.input-group-text { white-space: nowrap }` */

/* after — pl-string-input.css and pl-symbolic-input.css */
.pl-string-input .input-group-text[id$='-label'] {
  white-space: pre-wrap;
}
.pl-symbolic-input .input-group-text[id$='-label'] {
  white-space: pre-wrap;
}
```

**Why this is correct:**
- `pre-wrap` preserves literal spaces (the author's intent) while still allowing the label to
  wrap onto multiple lines — unlike `pre`, which would force a single line.
- The `[id$='-label']` scope targets **only** the label addon. Suffix and score-badge
  `.input-group-text` spans keep Bootstrap's `nowrap`, so nothing else changes.
- Empirically verified on the real rendered page: the gap from the math to the next word goes
  from `0 px` (eaten) to `4.19 px` (a real space) for both elements.

**Regression check (blast radius):**
- **Changed symbol(s):** two element stylesheets only. The selector matches
  `.input-group-text[id$='-label']` inside each element wrapper — i.e. the single label span.
- **Unchanged behavior:** plain-text labels, no-math labels, and the suffix/score-badge
  `.input-group-text` spans (which keep `white-space: nowrap`); confirmed via DOM computed-style
  inspection on the rendered page.
- **Not touched:** no JS, no Python logic, no `.mustache` markup, no SQL. The existing label
  `id$='-label'` hook already exists in both templates.
- **Red-team (siblings in the same class):** plain label, `$L$` (no trailing space), multi-space,
  and label + suffix — across both `pl-string-input` and `pl-symbolic-input`. None re-create the
  failure; the suffix span is verifiably left at `nowrap`.

**Alternatives considered:**
- `white-space: pre` — also preserves spaces but blocks wrapping of long labels; rejected.
- Overriding `display` (inline-block/block) on `.input-group-text` — broader blast radius (affects
  flex centering of suffix/badges) and did not, on its own, restore the space in testing; rejected.
- `&nbsp;` / `\;` in the label — these are the existing author-side workarounds the issue calls
  out; the point of this fix is that the plain space should just work.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** —
  reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness;
  reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** Render a question with `label="$L$ is "`; the label shows
`Lis`. Measured gap from the math to the first glyph of "is" = 0 px.

**Regression test added:**
`apps/prairielearn/elements/pl-string-input/pl-string-input_test.py` (new) and two tests in
`apps/prairielearn/elements/pl-symbolic-input/pl-symbolic-input_test.py`. Each asserts (a) the
label renders into a span with an `id$='-label'` hook and (b) the stylesheet carries the
`white-space: pre-wrap` rule scoped to that span. The CSS assertions are **red on the base
branch, green with this change**.
Run them: `uv run pytest apps/prairielearn/elements/pl-string-input/pl-string-input_test.py apps/prairielearn/elements/pl-symbolic-input/pl-symbolic-input_test.py`

**Neighbors:** the full pre-existing `pl-symbolic-input_test.py` suite (56 tests) still passes.

**Manual verification:** instructor preview of a question with math-plus-space labels — the labels
read `L is` (see before/after above), and plain-text / suffix rendering is unchanged.
