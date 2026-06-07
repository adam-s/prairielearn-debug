# Description

**What this fixes:** an inline `pl-multiple-choice` (`display="inline"`) now flows on the same line as adjacent HTML text inside a `<p>`, instead of being pushed onto a new line.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10538/evidence-assets/before-inline-mc.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10538/evidence-assets/after-inline-mc.jpg) |
| *Inline `pl-multiple-choice` (top, red box): the prompt is on one line and the choices drop below — misaligned. The inline `pl-integer-input` (bottom, green) is correctly inline.* | *The inline `pl-multiple-choice` choices are now on the same line as the prompt, matching `pl-integer-input`.* |

Red-team across display modes and answer content (block stays stacked & unchanged, inline wraps long options, dropdown unchanged, rich/markdown answers unchanged):

![red-team](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10538/evidence-assets/redteam-display-modes.jpg)
*Top to bottom: inline MC (fixed, one line), inline integer-input control, block MC (unchanged — stacked), inline MC with long wrapping options, inline dropdown (unchanged).*

**Upstream issue:** [`PrairieLearn/PrairieLearn#10538`](https://github.com/PrairieLearn/PrairieLearn/issues/10538)

**Root cause:** the inline radio variant rendered each choice in a block-level `<div class="form-check …">` (`apps/prairielearn/elements/pl-multiple-choice/pl-multiple-choice.mustache`). A `<div>` inside an author's `<p>` triggers the HTML parser's [tag-omission rule](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/p) and closes the `<p>` early, ejecting the choices from the inline flow. (This matches the diagnosis in the issue thread.)

**The change (before → after):**

```mustache
{{! per-choice wrappers in the radio branch }}
- <div class="form-check {{#inline}}form-check-inline d-inline-flex{{/inline}}{{^inline}}d-flex{{/inline}} align-items-center py-1 gap-2">
-     <label ...>
-         {{^hide_letter_keys}}<div class="pl-multiple-choice-key-label">({{key}})</div>{{/hide_letter_keys}}
-         <div class="ms-1 me-1 pl-multiple-choice-answer">{{{html}}}</div>
-     </label>
-     {{#display_feedback}}<div class="pl-multiple-choice-feedback">{{{feedback}}}</div>{{/display_feedback}}
- </div>
+ <span class="form-check {{#inline}}form-check-inline d-inline-flex{{/inline}}{{^inline}}d-flex{{/inline}} align-items-center py-1 gap-2">
+     <label ...>
+         {{^hide_letter_keys}}<span class="pl-multiple-choice-key-label">({{key}})</span>{{/hide_letter_keys}}
+         <span class="ms-1 me-1 pl-multiple-choice-answer">{{{html}}}</span>
+     </label>
+     {{#display_feedback}}<span class="pl-multiple-choice-feedback">{{{feedback}}}</span>{{/display_feedback}}
+ </span>
```

**Why this is correct:**
- A `<span>` is valid inline content inside a `<p>`, so it no longer triggers tag omission — the choices stay in the paragraph's inline flow.
- Layout is driven by the Bootstrap utility classes (`d-flex` for block, `d-inline-flex` / `form-check-inline` for inline), not by the tag, so a `<span>` carrying those classes renders **identically** to the old `<div>` in both modes. Block display is therefore visually unchanged; only inline is corrected — which directly addresses the backwards-compatibility concern raised in the issue.

**Regression check (blast radius):**
- **Changed symbol(s):** the radio-branch per-choice wrappers in `pl-multiple-choice.mustache` (4 elements, `<div>`→`<span>`). Consumed only by `pl-multiple-choice.render()` for `display` in {`inline`, `block`}; the `dropdown` branch and the submission/answer branches are untouched.
- **Unchanged behavior:** block display (covered by the new `test_block_question_panel_layout_unchanged` and by `exampleCourseQuestionsComplete.test.ts`); dropdown (`<select>` branch — no wrapper change); inline submission panel (already used `<span>`).
- **Not touched:** the answer-panel `<ul>` markup (a separate, non-inline-with-prose surface) and the element's Python logic — out of scope for this layout fix.
- **Red-team (siblings in the same class):** inline with long wrapping options, inline with rich answers (bold/code), and block with multiline/markdown answer content all render correctly; block screenshots are pixel-identical before/after. None re-create the failure. (`pl-checkbox` shares the same `<div class="form-check">` pattern and would have the same latent issue — left out of scope here; happy to follow up.)

**Alternatives considered:**
- *Conditional tag name* (`<{{#inline}}span{{/inline}}{{^inline}}div{{/inline}}>`, keeping `<div>` for block) — works at runtime but fails `htmlmustache check` (the parser can't read a mustache section inside a tag name), so it would break CI. The unconditional `<span>` is simpler and lint-clean, and block is provably unchanged.
- *Documenting "wrap inline MC in a `<span>`/use `display="dropdown"`"* — pushes the workaround onto every author; the element should produce inline-valid markup itself.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** preview a question with an inline `pl-multiple-choice` and an inline `pl-integer-input`, each next to text in a `<p>` (see issue). The MC choices land on a new line (~45 px below the prompt); the integer-input is inline (~0 px). Toggling the wrapper back to `<div>` reproduces it on demand.

**Regression test added:** `apps/prairielearn/elements/pl-multiple-choice/test_multiple_choice.py` — 3 tests:
- `test_inline_question_panel_has_no_block_wrappers` and `test_inline_submission_panel_has_no_block_wrappers` assert the inline render emits **no** `<div>` descendant; both **fail on the base branch** (wrapper reverted to `<div>`) and **pass with this change**.
- `test_block_question_panel_layout_unchanged` pins block display (keeps `form-check d-flex`, never `form-check-inline`).
Run: `uv run pytest apps/prairielearn/elements/pl-multiple-choice/test_multiple_choice.py` — 24 passed (21 pre-existing + 3 new).

**Neighbors:** `exampleCourseQuestionsComplete.test.ts` (full render+grade lifecycle of all v3 example questions, including `element/multipleChoice` block + inline) — all pass. `htmlmustache check` on the template — clean.

**Manual verification:** instructor preview of a question with inline `pl-multiple-choice` next to text — choices now share the prompt's line (before/after screenshots above). Verified across block (unchanged), wrapping inline options, rich answers, and dropdown.
