# Fix summary — issue-4371

## Symptom
`pl-string-input` / `pl-symbolic-input` labels that contain inline math followed by a
trailing space (e.g. `label="$L$ is "`) render with the space eaten: `Lis` instead of `L is`.

## Root cause
The label is emitted into `<span class="input-group-text" id="...-label">{{{label}}}</span>`.
Bootstrap 5.3's `.input-group-text` sets `white-space: nowrap`. MathJax typesets `$L$` into a
**block-level** `mjx-container` (computed `display: block`). Under `white-space: nowrap`, the
literal whitespace in the following text run collapses against that block edge, so the gap
between the math and the next word renders as **0 px**.

Empirical proof (live rendered page, gap from `$L$` right edge to the first glyph of "is"):
- before: `0 px`  (string-input AND symbolic-input)
- after : `4.19 px` (a real space)

This matches the maintainer's own diagnosis in the issue thread (whitespace trimming around the
flex/block math item).

## Fix
Add a CSS rule, scoped to the **label** span only, in each element's stylesheet:

```css
.pl-string-input .input-group-text[id$='-label'] { white-space: pre-wrap; }
/* and the pl-symbolic-input twin */
```

`pre-wrap` preserves the literal spaces while still allowing the label to wrap (unlike `pre`).
The `[id$='-label']` scope means suffix/badge `.input-group-text` spans keep Bootstrap's
`nowrap` — verified unchanged.

## Files changed
- `apps/prairielearn/elements/pl-string-input/pl-string-input.css`  (+rule)
- `apps/prairielearn/elements/pl-symbolic-input/pl-symbolic-input.css` (+rule)
- `apps/prairielearn/elements/pl-string-input/pl-string-input_test.py` (new — regression test)
- `apps/prairielearn/elements/pl-symbolic-input/pl-symbolic-input_test.py` (+2 regression tests)

## Verification
- Browser before/after (real rendered question): math labels go from `Lis` -> `L is`.
- Regression test RED on base (CSS rule absent) -> GREEN with fix; markup-hook tests green on both.
- Neighbors: full `pl-symbolic-input_test.py` (56 pre-existing tests) green.
- Red-team siblings (plain label, no-space `$L$`, multi-space, label+suffix, both elements):
  no regression; suffix span retains `white-space: nowrap`.

## Blast radius
Two CSS rules, each matching only `.input-group-text[id$='-label']` inside the respective
element wrapper. No JS, no Python logic, no markup change, no SQL. Every other `.input-group-text`
(suffix, score badges) is untouched.
