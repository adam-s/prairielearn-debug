# issue-5902: "Invalid" responses should be identified beside the question (not only in the submitted answer panel)

Source: https://github.com/PrairieLearn/PrairieLearn/issues/5902

## Problem
When a student's submission to a file-backed editor element is invalid/ungradable
(e.g. a required file left empty → format error), the "Invalid" indicator appears
only in the submitted-answer panel, not **beside the input** in the question panel.
This is inconsistent across elements: `pl-file-upload` already shows an "Invalid"
badge beside its input, but `pl-file-editor` and `pl-rich-text-editor` do not.

## Scope (the concrete defect)
The issue is a checklist. Already resolved on current master: pl-string-input,
pl-symbolic-input, pl-big-o-input, pl-integer-input, pl-number-input,
pl-units-input (per maintainer comment + PR #7934), pl-file-upload, and
pl-order-blocks (merged PR #14665). Still unchecked **and still defective** on
master `e21c3f14`: **pl-file-editor** and **pl-rich-text-editor**.

## Reproduce
1. Sync exampleCourse with a question containing pl-file-upload + pl-file-editor +
   pl-rich-text-editor (see setup.sh → element/invalidIndicatorCompare).
2. Open the question preview as instructor: `/pl/course/1/question/121/preview`.
3. Click "Save" with all three inputs left empty (triggers a format error in each).
4. Observe the question panel.

## Expected vs Actual
- Expected: all three elements show an "Invalid" badge beside their input.
- Actual: only pl-file-upload shows it. pl-file-editor and pl-rich-text-editor show
  nothing beside the input (the error is visible only in the submission panel).

Empirical evidence (scenario `BADGE_INFO`, before fix):
`{"fileUpload":{"hasBadge":true},"fileEditor":{"hasBadge":false},"richText":{"hasBadge":false}}`

Screenshots: `card-file-upload-before-fix.jpg` (badge present),
`card-file-editor-before-fix.jpg` / `card-rich-text-before-fix.jpg` (no badge).

## Root-cause hypothesis (confirmed)
Layer: Python element render (TS⇄Python boundary — the zygote-rendered element HTML).
`pl-file-editor.parse` / `pl-rich-text-editor.parse` record the format error only
under the shared `_files` key (`pl.add_files_format_error`), which the **submission
panel** surfaces. They never set the per-element `data["format_errors"][answer_name]`,
their `render()` never reads it, and their `.mustache` has no `{{#parse_error}}`
block — so nothing renders beside the input. The sibling `pl-file-upload` already
does all three (its local `add_format_error` records both keys; render passes
`parse_error`; the mustache has the badge block). The fix mirrors that idiom.

Ring-0 suspect files:
- `apps/prairielearn/elements/pl-file-editor/pl-file-editor.py` (+ `.mustache`)
- `apps/prairielearn/elements/pl-rich-text-editor/pl-rich-text-editor.py` (+ `.mustache`)
- Idiom mirrored from `apps/prairielearn/elements/pl-file-upload/pl-file-upload.py`
