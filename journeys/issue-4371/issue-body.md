### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#4371`](https://github.com/PrairieLearn/PrairieLearn/issues/4371)

**Summary:** A `pl-string-input` / `pl-symbolic-input` element label that contains inline math
followed by a literal space (e.g. `label="$L$ is "`) renders with the space eaten — the label
shows `Lis` instead of `L is`.

**Affected area:** Question rendering — the label addon of `pl-string-input` and
`pl-symbolic-input` (the Bootstrap `.input-group-text` that holds the label).

**Steps to reproduce:**
1. Author a question with `<pl-string-input answers-name="x" label="$L$ is "></pl-string-input>`
   (and/or the `pl-symbolic-input` twin).
2. Open the question (instructor preview or student view); MathJax typesets the `$L$`.
3. Read the label next to the input box.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/instructor/question/:qid/preview`

**Expected:** `L is` — the literal space after `$L$` is preserved between the math and the word.

**Actual:** `Lis` — the space between the typeset math and the following text is collapsed.
Measured gap from the math's right edge to the first glyph of "is" = **0 px**.

**Environment:** reproduced on `origin/master` (base `e21c3f14`); persona: instructor preview;
Chromium. Pure client-side CSS rendering — no DB state involved.

### Root cause

The label is rendered into `<span class="input-group-text" id="...-label">{{{label}}}</span>`.
Bootstrap 5.3's `.input-group-text` sets `white-space: nowrap`, and MathJax typesets `$L$` into a
**block-level** `mjx-container`. Under `white-space: nowrap`, the literal whitespace in the
following text run collapses against that block edge, so the space disappears. (This is the same
mechanism a maintainer noted in the upstream thread — whitespace trimming around the math item.)

### Fix proposal

A CSS rule scoped to the label span only — `white-space: pre-wrap` — preserves the literal
spaces while still allowing the label to wrap. See the linked fork PR for the change, the
regression test (red on base, green with the fix), and before/after screenshots.
