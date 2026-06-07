# Description

**What this fixes:** A `pl-file-editor` submission now shows the saved file's name and contents in the "Submitted answer" panel by default, instead of a blank box that makes students think their answer was not saved.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-9806/evidence-assets/evidence-before.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-9806/evidence-assets/evidence-after.jpg) |
| *Submission panel is blank — no file name or contents.* | *Submission panel shows the file name and saved contents.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#9806`](https://github.com/PrairieLearn/PrairieLearn/issues/9806)

**Root cause:** `apps/prairielearn/elements/pl-file-editor/pl-file-editor.py` `render()` returned `""` for every panel except `question`, so it drew nothing in the submission panel — even though the submitted file is already in `data["submitted_answers"]["_files"]`. `pl-file-editor` was the only common input element that showed nothing for its submission by default.

**The change (before → after):**

```python
# before — nothing is ever rendered outside the question panel
def render(element_html, data):
    if data["panel"] != "question":
        return ""
    ...

# after — the submission panel renders the saved file (opt-out via attribute)
def render(element_html, data):
    if data["panel"] == "submission":
        return render_submission(element_html, data)
    if data["panel"] != "question":
        return ""
    ...

def render_submission(element_html, data):
    # show-file-in-submission="false" lets a course render the submission itself
    # (e.g. pl-file-preview) without showing the file twice; AI grading is skipped.
    # pl-file-editor only stores UTF-8 text, so decode and show it inline; mustache
    # escapes the contents.
    ...
```

**Why this is correct:**
- The submitted file is already present in `data["submitted_answers"]["_files"]`; the element simply wasn't rendering it. Showing it makes `pl-file-editor` consistent with every other input element (e.g. `pl-string-input`), which display their submitted answer by default.
- The contents are decoded from the stored base64 and rendered through mustache's escaping `{{ }}`, so a file containing markup cannot inject HTML.
- Backward compatibility is preserved by the `show-file-in-submission` attribute (default `true`): courses that already render the submission with `pl-file-preview`/`pl-xss-safe` set it to `false` to avoid a duplicate display.

**Regression check (blast radius):**
- **Changed symbol(s):** `pl-file-editor.render` (new `submission` branch) + new `render_submission` and `pl-file-editor-submission.mustache`. `render` is called only by the question renderer, once per panel; the new branch affects only the `submission` panel. Question and answer panels are unchanged (verified: `test_question_panel_still_renders_editor`, `test_answer_panel_renders_nothing`).
- **Unchanged behavior:** `prepare`/`parse`/`test`/`get_answer_name` are untouched; the question-panel editor still renders and pre-populates the same way.
- **Not touched:** `pl-file-upload` has the same historical gap but is a separate element and out of scope here.
- **Red-team (siblings in the same class):** exercised empty/blank file, large file (10k lines), multiple editors in one question (each shows only its own file), the opt-out, XSS in contents, AI grading, and non-UTF8 contents — none re-create the failure or leak another element's file.

**Alternatives considered:**
- *Show only a "your answer was saved" message* — fixes the confusion but hides what was actually submitted; showing the content is strictly more useful and matches sibling elements.
- *Reuse `pl-file-preview`'s interactive list (download + lazy preview)* — richer, but its client script is served per-element and can't be loaded from another element without duplicating it, and it adds an async fetch + a "blank until you click Show preview" step. Inline text is smaller, dependency-free, and fits an element that only ever holds text.
- *Make the default opt-in instead of opt-out* — leaves the reported blank-box experience as the default for everyone who hasn't already added a preview, which is the majority and the source of the confusion.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** Open a `pl-file-editor` question with no `<pl-submission-panel>` preview, save an answer, and view the submission — the panel body is blank.

**Regression test added:** `apps/prairielearn/elements/pl-file-editor/pl_file_editor_test.py` — fails on the base branch (the submission panel renders `''`), passes with this change.
Run it: `uv run pytest apps/prairielearn/elements/pl-file-editor/pl_file_editor_test.py`

**Neighbors:** full Python element/lib suite passes (2246 tests). `testCourseQuestions` (6) and `exampleCourseQuestions` (65) pass — these render `pl-file-editor` questions through all panels, including questions that already use `pl-file-preview` (the duplication path renders with no error). `gradingMethods` passes except for the External-grading socket tests, which fail identically on the base branch in this environment (no external grader host).

**Manual verification:** As a student, save a file in a `pl-file-editor` question without a submission-panel preview; the submission now shows the file name and contents (before/after above). Setting `show-file-in-submission="false"` restores the previous blank behavior for courses that render the submission themselves.
