# Fix summary — issue-10538: align HTML text with inline pl-multiple-choice

**Upstream:** https://github.com/PrairieLearn/PrairieLearn/issues/10538 (OPEN, no fixing PR — maintainer-endorsed direction)

## Root cause (one sentence)
The inline (`display="inline"`) radio variant of `pl-multiple-choice` wrapped each
choice in a block-level `<div>`, which — per the HTML parser's "tag omission" rule —
prematurely closes an author's surrounding `<p>`, kicking the choices out of the
inline flow so they drop to a new line instead of staying beside the prompt text.

## The fix (smallest sufficient)
`apps/prairielearn/elements/pl-multiple-choice/pl-multiple-choice.mustache`: change
the four per-choice wrapper elements in the radio branch from `<div>` to `<span>`.
Layout is driven by the Bootstrap classes (`d-flex` for block, `d-inline-flex` /
`form-check-inline` for inline), so a `<span>` with those classes renders **identically**
to the old `<div>` for both display modes — but a `<span>` is valid inline content, so
it no longer closes the author's `<p>`. Unconditional `<div>`→`<span>` (not a
conditional tag) keeps the template lint-clean (`htmlmustache check`) and is the
smallest change that removes the symptom.

```
- <div class="form-check {{#inline}}form-check-inline d-inline-flex{{/inline}}{{^inline}}d-flex{{/inline}} ...">
-   ... <div class="pl-multiple-choice-key-label">({{key}})</div>
-       <div class="ms-1 me-1 pl-multiple-choice-answer">{{{html}}}</div>
-   ... <div class="pl-multiple-choice-feedback">{{{feedback}}}</div>
- </div>
+ <span class="form-check {{#inline}}form-check-inline d-inline-flex{{/inline}}{{^inline}}d-flex{{/inline}} ...">
+   ... <span class="pl-multiple-choice-key-label">({{key}})</span>
+       <span class="ms-1 me-1 pl-multiple-choice-answer">{{{html}}}</span>
+   ... <span class="pl-multiple-choice-feedback">{{{feedback}}}</span>
+ </span>
```

## Empirical evidence (harness)
Question with an inline `pl-multiple-choice` and an inline `pl-integer-input` (control),
each next to text inside a `<p>`. Measured the vertical gap between the prompt-text top
and the input-widget top (px), and screenshotted, before vs after:

| metric | before (bug) | after (fix) | control: pl-integer-input |
|---|---|---|---|
| MC prompt→choices gap | **+45 px** (choices on a new line) | **−1 px** (same line) | −10 px (inline) |
| paragraph height | 24 px (text only) | 34 px (text + choices) | 38 px |

Screenshots: `pr-before/01-inline-mc-vs-integer.jpg` (broken) →
`pr-after/01-inline-mc-vs-integer.jpg` (fixed).

## Regression test (PL idiom, red→green)
`apps/prairielearn/elements/pl-multiple-choice/test_multiple_choice.py` (+3 tests):
- `test_inline_question_panel_has_no_block_wrappers` — inline render has **no** `<div>`
  descendant (and keeps `form-check-inline`). **Red** when the wrapper is reverted to
  `<div>` (proven by in-place toggle), **green** with the fix.
- `test_inline_submission_panel_has_no_block_wrappers` — inline submission panel too.
- `test_block_question_panel_layout_unchanged` — block keeps `form-check d-flex`, never
  `form-check-inline`, both choices present (backwards compatibility).
All 24 element tests pass (21 pre-existing + 3 new). `htmlmustache check`: clean.

## Red-team (siblings in the same class) — all hold
- **Block display:** renders identically before/after, incl. **rich/multiline (markdown)
  answer content** — pixel-identical screenshots. (`d-flex` span = block-level flex.)
- **Inline with long, wrapping options:** choices flow inline and wrap gracefully.
- **Inline with rich answers (bold/code):** inline, formatting preserved.
- **Dropdown display:** untouched (`<select>`, no `<div>` wrappers; uses a separate branch).
- **Submission & answer panels:** inline submission already used `<span>` (unaffected);
  the only `<div>`s were in the radio question branch this fix targets.

## Neighbors
- `element/multipleChoice` (example course, block + inline parts) renders correctly via
  the full pipeline.
- `exampleCourseQuestionsComplete.test.ts` — full render+grade lifecycle of all v3
  example questions (see PR Testing for result).

## Notes
- **Bootstrap:** PL is on Bootstrap 5 only (5.3.x); the issue-era "check BS4 & BS5"
  concern is moot. The fix is class-driven and BS5-native.
- **Docs:** no change — the `display` attribute's documented behavior is unchanged
  (internal markup only).
- **Backwards compatibility** (the maintainer's stated concern): block display is
  byte-for-byte visually unchanged; only inline gains the corrected behavior.

## Double-up?
No competing open PR. The maintainer (nwalters512) diagnosed the same root cause
(tag omission) and endorsed the `<div>`→`<span>` direction in the issue thread; this
implements it with the class-driven refinement so block display is provably unchanged.

GENERALIZE candidate: see end of journey.
