### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#5902`](https://github.com/PrairieLearn/PrairieLearn/issues/5902)

**Summary:** When a submission to a file-backed editor element is invalid/ungradable (e.g. a required file left empty → format error), the "Invalid" indicator is shown only in the submitted-answer panel, not beside the input in the question panel. This is inconsistent across elements.

**Affected area:** question rendering for `pl-file-editor` and `pl-rich-text-editor` (instructor preview and student question view).

**Steps to reproduce:**
1. Create a question with a `pl-file-upload`, a `pl-file-editor`, and a `pl-rich-text-editor`, each requiring input (no `allow-blank`).
2. Open the question and submit with all three inputs left empty (each gets a format error).
3. Look at the question panel, beside each input.

**Expected:** All three elements show an "Invalid" badge beside their input (as `pl-file-upload` already does), so a student sees which input is invalid without scrolling to the submission panel.

**Actual:** Only `pl-file-upload` shows the badge. `pl-file-editor` and `pl-rich-text-editor` show nothing beside the input — the error is visible only in the submitted-answer panel.

This is the remaining unchecked work on the upstream checklist: `pl-string-input`, `pl-symbolic-input`, `pl-big-o-input`, `pl-integer-input`, `pl-number-input`, `pl-units-input`, `pl-file-upload`, and `pl-order-blocks` already show the badge on master; `pl-file-editor` and `pl-rich-text-editor` do not.

**Environment:** reproduced on master `e21c3f14` · persona: instructor (preview) and student · element render (Python).
