# Fix summary — issue-9806: Blank submitted answer is confusing for pl-file-editor

Upstream issue: https://github.com/PrairieLearn/PrairieLearn/issues/9806 (OPEN, no PR)

## Problem (plain language)
When a student saves an answer in a `pl-file-editor`, the "Submitted answer" panel
renders **blank** unless the course author manually adds a preview element
(`pl-file-preview` / `pl-xss-safe`) inside `<pl-submission-panel>`. Students read the
empty box as "my answer didn't save" — confirmed by the reporter via student emails and
CBTF incident reports. Every other input element (`pl-string-input`, etc.) shows its
submitted value by default; `pl-file-editor` was the outlier.

## Root cause
`apps/prairielearn/elements/pl-file-editor/pl-file-editor.py:render()` short-circuited
with `if data["panel"] != "question": return ""` — it emitted markup **only** for the
question panel and nothing for the submission panel. The submitted file is already
present in `data["submitted_answers"]["_files"]` (written by `parse()`), so the data was
available; the element simply never rendered it.

Empirical proof (ring-0 trace, submission panel):
`element:pl-file-editor.render panel render {"panel": "submission", "n_submitted_files": 1, "submitted_names": ["answer.py"], "returns_blank": true}`
— the file is present, yet render returns blank.

## What changed and why
- `render()` now dispatches the **submission** panel to a new `render_submission()`,
  which shows the saved file's name and contents inline (the editor only ever stores
  UTF-8 text, so it decodes the base64 contents and renders them in a `<pre><code>`
  block; mustache auto-escapes, so file contents can't inject HTML).
- New boolean attribute **`show-file-in-submission`** (default `true`) is the opt-out:
  courses that render the submission themselves (e.g. with `pl-file-preview`) set it to
  `false` to avoid showing the file twice. This directly answers the maintainers'
  backward-compatibility concern (many courses already add `pl-file-preview`).
- Submission render is skipped for AI grading (matches `pl-file-preview`), the answer
  panel still renders nothing, and the question panel is unchanged.
- Docs updated (`docs/elements/pl-file-editor.md`): new attribute row + revised default
  behavior. No changeset (apps/prairielearn is private). No schema change (element
  attributes are validated via `pl.check_attribs`, not JSON schema). No DB/query change.

## Evidence
- **Before:** `screenshots/before-submission-panel.jpg` — "Submitted answer" body blank.
- **After:** `screenshots-after-fix/02-submission-panel-after.jpg` — shows
  `answer.py` (green check + filename) and the file content `def f(n): / pass`.
- **Regression test:** `apps/prairielearn/elements/pl-file-editor/pl_file_editor_test.py`
  — RED on base (4 bug-revealing assertions fail: submission renders `''`), GREEN with
  fix (8/8).
- **Red-team:** 17-case slice (`journeys/issue-9806/slice-probe.py`) all pass — empty
  file, large file (10k lines), multiple editors (each shows only its own file), opt-out,
  XSS escaping, AI grading, non-UTF8 fallback, answer panel, question panel.
- **Neighbors:** full Python suite 2246 ✓; testCourseQuestions 6 ✓ (exercises file-editor
  questions incl. the existing `pl-file-preview` duplication path with no error);
  exampleCourseQuestions 65 ✓ (renders `element/fileEditor`); gradingMethods 68 ✓ (the
  only 4 failures — External-grading socket tests — fail identically on base →
  environmental, not from this change).

## Backward-compatibility note
A course that already renders the submission with `pl-file-preview` will now show the
file twice unless it sets `show-file-in-submission="false"`. This is the deliberate,
documented tradeoff: the default fixes the out-of-the-box blank-box confusion (the
reported harm), and the one-attribute opt-out gives existing courses a clean escape —
exactly the mechanism the maintainers asked for in the issue thread.
