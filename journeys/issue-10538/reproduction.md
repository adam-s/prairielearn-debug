# issue-10538: align html text with pl-multiple-choice

Source: https://github.com/PrairieLearn/PrairieLearn/issues/10538 (OPEN, no fixing PR)

## Problem
When `pl-multiple-choice display="inline"` (radio variant) is placed inside a `<p>`
next to adjacent HTML text, the element does NOT flow inline with that text. The
text and the choices end up on separate lines / vertically misaligned, instead of
sharing one line as `pl-integer-input display="inline"` does in the same position.

## Reproduce
1. Author a question whose `question.html` has:
   ```html
   <p>The slope of the line is
     <pl-multiple-choice answers-name="slope1" display="inline">
       <pl-answer correct="false">positive</pl-answer>
       <pl-answer correct="true">negative</pl-answer>
       <pl-answer correct="false">zero</pl-answer>
     </pl-multiple-choice>
   </p>
   <p>The slope of the line is
     <pl-integer-input answers-name="slope2" display="inline"></pl-integer-input>
   </p>
   ```
2. Render the question (instructor preview).
3. Observe: the integer-input line is inline; the multiple-choice line is broken —
   "The slope of the line is" sits on its own line and the radio choices drop below.

## Expected vs Actual
- Expected: prompt text and inline radio choices share one baseline-aligned line
  (parity with `pl-integer-input display="inline"`).
- Actual: the `<p>` is split — leading text on one line, choices on the next.

## Root-cause hypothesis
Frontend / HTML parsing (browser HTML5 tag-omission), NOT CSS vertical-align.

The inline radio template renders each choice as
`<div class="form-check form-check-inline …">…</div>`. Per the HTML spec, a `<p>`
element is auto-closed by the parser when a block-level element (`<div>`) is
encountered before `</p>` (https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p
"Tag omission"). PrairieLearn's server-side `traverse_and_replace`
(`apps/prairielearn/python/prairielearn/internal/traverse.py`) reconstructs the page
by **string splicing** — it does not re-parse the document — so the author's `<p>`
opening tag is sent verbatim with the element's `<div>` markup inside it. The
**browser** then closes the `<p>` at the first `<div>`, kicking the choices out of
the paragraph's inline flow. `pl-integer-input`/dropdown render only inline
(`<span>`/`<input>`/`<select>`), so they don't trip the rule.

Ring-0 suspect file: `apps/prairielearn/elements/pl-multiple-choice/pl-multiple-choice.mustache`
(the `{{#inline}}` radio branch — the inner `<div class="form-check …">` wrappers).
Fix direction (maintainer-endorsed in the issue thread): render the inline variant's
wrappers as `<span>` (inline) instead of `<div>`, preserving the block variant.

## Issue thread (maintainer guidance)
- nwalters512: tag-omission is the cause; resolve backwards-compatibly by rendering
  `<span>` wrappers instead of `<div>`. Check Bootstrap 4 & 5, block & inline, short
  & wrapping options.
- mfsilva22 / eliotwrobson: replace `<div>` with `<span>` in the mustache template.
