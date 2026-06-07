# issue-14858: Add "Invalid" badge to pl-image-capture when image is expected but not submitted

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14858

## Problem
When `pl-image-capture` has `allow-blank="false"` (the default) and the student
submits without an image, the submission is correctly marked invalid — but the
element renders no visual indication of *why*. Every other input element shows a
small red "Invalid" badge for a format error; image-capture does not.

## Reproduce
1. A question with `<pl-image-capture file-name="solution.jpg">` (allow-blank
   defaults to false).
2. Submit with no image captured.
3. parse() records a format error ("No image was submitted for solution.jpg.")
   so the grade panel says "invalid", but the image-capture card itself shows
   nothing — no badge, no color.

## Expected vs Actual
- Expected: a per-element "Invalid" badge (red, with a "More info…" popover
  naming the error) on the image-capture card, matching pl-file-upload / the
  other input elements; ideally the card also picks up a red treatment.
- Actual: no badge, no color — the student can't tell the missing image is the
  problem.

## Root-cause hypothesis
Not a logic bug — a missing render branch. `render()` never reads this element's
format error, and the mustache has no badge markup.

The established idiom (pl-file-upload, pl-number-input, …) is: scope the format
error under the element's *answer name* in `data["format_errors"]`, and render a
`{{#parse_error}}` badge block. pl-image-capture's `parse()` only writes to the
shared `format_errors["_files"]` aggregate, and `render()` ignores it entirely.

Ring-0 suspect files:
- `apps/prairielearn/elements/pl-image-capture/pl-image-capture.py` (parse/render)
- `apps/prairielearn/elements/pl-image-capture/pl-image-capture.mustache` (badge markup)

## Fix (Design B — canonical, mirrors pl-file-upload)
- Add `add_format_error(answer_name, data, msg)` helper that records the error
  under **both** `_files` (aggregate) and `format_errors[answer_name]`
  (per-element) — copied from pl-file-upload's helper of the same name.
- Route all `parse()` (and `test()`) error sites through it.
- `render()` reads `data["format_errors"].get(answer_name, [])` → `parse_error`.
- mustache: red `text-bg-danger` "Invalid" badge + "More info…" popover in the
  card-header, plus `border-danger` on the card (the author's "card turns red").

Rejected the blind first-draft (substring scan of the shared `_files` list):
`file_name in err` is fragile — "1.jpg" matches "11.jpg" — and couples to the
exact error wording. answer_name scoping is what the other elements do.

## Double-up note
Upstream PR #15097 is open against this issue — compare our approach after the
fix is proven (do not look before, to keep the solve honest).
