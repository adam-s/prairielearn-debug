### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#10538`](https://github.com/PrairieLearn/PrairieLearn/issues/10538)

**Summary:** An inline `pl-multiple-choice` element (`display="inline"`) placed next to HTML text inside a `<p>` does not flow inline with that text — the choices drop to a separate line — because the element renders block-level `<div>` wrappers that trip the HTML parser's `<p>` "tag omission" rule.

**Affected area:** Question rendering — the `pl-multiple-choice` element with `display="inline"` (radio variant), used inline with surrounding prose.

**Steps to reproduce:**
1. Author a question whose `question.html` contains:
   ```html
   <p>
     The slope of the line is
     <pl-multiple-choice answers-name="slope1" display="inline">
       <pl-answer correct="false">positive</pl-answer>
       <pl-answer correct="true">negative</pl-answer>
       <pl-answer correct="false">zero</pl-answer>
     </pl-multiple-choice>
   </p>
   <p>
     The slope of the line is
     <pl-integer-input answers-name="slope2" display="inline"></pl-integer-input>
   </p>
   ```
2. Preview the question.
3. Compare the two lines.

**PrairieLearn URL (if applicable):** any question preview, e.g. `/pl/course/:id/question/:qid/preview`

**Expected:** the prompt text and the inline radio choices share one line (baseline-aligned), exactly as `pl-integer-input display="inline"` does in the same position.

**Actual:** "The slope of the line is" sits on its own line and the radio choices drop to the line below — a vertical gap of ~45 px (measured) versus the inline integer-input's ~0 px. The `pl-multiple-choice` choices are not aligned with the adjacent text.

**Root cause:** The inline radio template renders each choice inside a block-level `<div class="form-check …">`. Per the HTML spec, a `<p>` is auto-closed when a block-level element (`<div>`) is parsed before the closing `</p>` (["tag omission"](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p)). PrairieLearn splices the element's rendered markup into the author's HTML by string reconstruction (server side it is not re-parsed), so the browser receives the author's `<p>` containing the element's `<div>` and closes the paragraph early — ejecting the choices from the inline flow. `pl-integer-input` / the dropdown variant render only inline tags, so they are unaffected.

**Environment:** reproduced on current `master` (commit `e21c3f14`); instructor question preview; Chromium. PrairieLearn is on Bootstrap 5.3.x.
