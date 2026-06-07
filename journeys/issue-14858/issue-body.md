### Summary

`pl-image-capture` shows **no per-element indication** when a required image
(`allow-blank="false"`, the default) is submitted blank. The submission is
correctly marked invalid, but the image-capture card itself renders nothing — no
badge, no color — so the student can't tell *which* element is the problem. Every
other input element (`pl-file-upload`, `pl-number-input`, …) shows a small red
"Invalid" badge for a format error.

This tracks the upstream report:
[`PrairieLearn/PrairieLearn#14858`](https://github.com/PrairieLearn/PrairieLearn/issues/14858)

### Steps to reproduce

1. A question with `<pl-image-capture file-name="solution.jpg">` (required).
2. Submit with no image captured.
3. The grade panel says the submission is invalid, but the image-capture card
   shows no reason why.

### Expected

A per-element "Invalid" badge on the image-capture card (with a "More info…"
popover naming the error), matching the other input elements — and a red card
treatment, as the upstream author suggested.

### Actual

No badge, no color. (See the before/after in the linked PR.)

### Notes

There is also an open upstream PR (#15097) for this issue; it scopes the error by
**substring-scanning the shared `format_errors["_files"]` list** (`if file_name in
e`), which its own review flagged as producing false positives for similar
filenames (e.g. `work.jpg` matching `extra-work.jpg`). The fix proposed here scopes
the error by the element's **answer name** instead — the same mechanism
`pl-file-upload` already uses — which avoids that bug entirely.
