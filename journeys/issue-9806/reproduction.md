# issue-9806: Blank submitted answer is confusing for pl-file-editor

Source: https://github.com/PrairieLearn/PrairieLearn/issues/9806 (OPEN, no PR)

## Problem
When a student saves an answer in a `pl-file-editor` element, the "Submitted answer"
(submission) panel renders **blank** unless the course author has manually added a
preview element (`pl-file-preview` / `pl-xss-safe`) inside `<pl-submission-panel>`.
Students read the empty box as "my answer did not save" (confirmed by maintainer via
emails + CBTF incident reports).

## Reproduce
1. Create a question whose `question.html` has a `pl-file-editor` and **no**
   `<pl-submission-panel>` preview (the out-of-the-box authoring).
2. As a student, type into the editor and click **Save**.
3. Open the submission ("Submitted answer" panel).
4. The panel body is empty — no file name, no content, no confirmation.

## Expected vs Actual
- Expected: the submission panel shows some representation of the saved file — its
  name/content/preview, or at minimum a "your answer was saved" confirmation — the way
  every other input element (pl-string-input, pl-number-input, …) shows its submission
  by default. (Reporter's options 1/2/3; maintainers agree a default display is wanted.)
- Actual: blank box.

## Root-cause hypothesis
Element-render layer (Python), not API/SQL. `pl-file-editor.py:render()` short-circuits
with `if data["panel"] != "question": return ""` — it only ever emits markup for the
**question** panel. The mustache template is likewise wrapped entirely in
`{{#question}}…{{/question}}`. So the element contributes **nothing** to the submission
panel; the box is blank by construction. The submitted file is already present in
`data["submitted_answers"]["_files"]` (written by `parse()` → `pl.add_submitted_file`),
so the data needed to render a preview is available — the element simply never renders it.

Sibling idiom to mirror: `pl-file-preview.py` renders exactly this file list (name +
download + collapsible preview) for `panel == "submission"`, and is the maintainer's
recommended manual workaround. `pl-file-upload` has the identical gap (also returns ""
for non-question panels) but is out of scope for this issue.

Ring-0 suspect file: `apps/prairielearn/elements/pl-file-editor/pl-file-editor.py`
(`render()`), plus `apps/prairielearn/elements/pl-file-editor/pl-file-editor.mustache`.

## Backward-compatibility constraint (load-bearing — flagged 3× by maintainers)
Many courses already add `<pl-submission-panel><pl-file-preview></pl-file-preview></pl-submission-panel>`.
A default preview must NOT force those courses into a duplicated preview. Fix therefore
adds the default submission display **with an opt-out attribute** so existing courses can
suppress it (and avoid duplication) with a single attribute. Default-on fixes the blank
box out-of-the-box; opt-out answers the maintainers' stated blocker.

## Layer / surface
TS⇄Python element render (zygote) → submission panel HTML. Reproduce via the running
stack with a real question + a Playwright screenshot of the blank panel (visual bug →
screenshot REQUIRED), and assert the rendered submission HTML with a route test
(`helperServer` + `fetchCheerio`) — the maintainer-trusted regression idiom.
