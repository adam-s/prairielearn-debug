# Description

**What this adds:** a per-element **"Invalid"** badge on `pl-image-capture` when a
submission has a format error (the common case: a required image,
`allow-blank="false"`, left blank) — matching `pl-file-upload` and the other input
elements — plus a red card border. Previously the submission was marked invalid
with **no indication on the element itself**.

| Before — invalid blank submission, no indication | After — red "Invalid" badge + "More info…" + red border |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14858/evidence-assets/14858-before.png) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14858/evidence-assets/14858-after.png) |
| *Required image left blank: the card looks identical to an empty, untouched one — the student can't tell this is why the submission is invalid.* | *The card-header gains a red "Invalid ⚠" badge with a popover naming the error, and the card border turns red.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#14858`](https://github.com/PrairieLearn/PrairieLearn/issues/14858)

**Root cause:** not a logic bug — a missing render branch. `pl-image-capture`'s
`parse()` recorded format errors only in the shared `format_errors["_files"]`
aggregate, and `render()` never read them, so the element had no per-element error
state and the mustache had no badge markup.

**The change (before → after):**

```python
# before — error only in the shared "_files" aggregate; render() ignores it
pl.add_files_format_error(data, f"No image was submitted for {file_name}.")

# after — a helper records the error under BOTH "_files" and this element's
# answer name (exactly the pattern pl-file-upload already uses), so render() can
# scope it to this card:
def add_format_error(answer_name, data, error_string):
    pl.add_files_format_error(data, error_string)
    if answer_name not in data["format_errors"]:
        data["format_errors"][answer_name] = []
    data["format_errors"][answer_name].append(error_string)
```

```python
# render() — surface this element's error as parse_error
file_errors = data["format_errors"].get(answer_name, [])
parse_error = "<br>".join(file_errors) if file_errors else None
# ... html_params["parse_error"] = parse_error
```

```html
<!-- pl-image-capture.mustache — badge in the card-header, red border on the card -->
class="image-capture-card card mb-3 bg-light{{#parse_error}} border-danger{{/parse_error}}"
...
{{#parse_error}}
  <span class="badge text-bg-danger">Invalid <i class="fas fa-exclamation-triangle"></i></span>
  <a ... data-bs-toggle="popover" title="Format error" data-bs-content="{{parse_error}}">More info…</a>
{{/parse_error}}
```

**Why this is correct:**
- Scoping by the element's **answer name** is the established idiom
  (`pl-file-upload`, `pl-number-input`, …). It's robust: two captures whose file
  names are substrings of each other (`work.jpg` / `extra-work.jpg`) never
  cross-trigger.
- The error is still recorded in `format_errors["_files"]` exactly as before, so
  the aggregate submission summary is byte-for-byte unchanged. The only addition
  is the per-element key the badge reads.
- The badge renders **only** under `{{#parse_error}}` (i.e. only when this element
  has an error), so clean/untouched renders are unchanged. `allow-blank="true"`
  produces no error, hence no badge.

**Regression check (blast radius):**
- **Changed:** `pl-image-capture.py` (`parse`/`render`/`test` route through the
  new helper) and `pl-image-capture.mustache` (badge markup). No other element or
  shared code is touched.
- **Full Python suite:** `apps/prairielearn/elements` + `apps/prairielearn/python`
  = **2242 passed, 0 failed**.
- **Cross-layer:** the TS tests that render this element —
  `variantAccess.test.ts` and `ai-grading-util.test.ts` = **46 passed**. (The AI
  grading render path returns before the badge logic, so its output is unchanged.)
- **Red-team siblings:** `allow-blank="true"` (optional capture) shows **no**
  badge — verified by both a unit test and the live render (the third capture in
  the example question stays clean).

**Relationship to the open upstream PR #15097:** that PR addresses the same issue
but scopes the error by **substring-scanning `format_errors["_files"]**
(`if file_name in e`) — which its own review flagged as producing false positives
for similar filenames. This change scopes by **answer name** instead, avoiding that
bug, and additionally adds the red card treatment the upstream author asked for
plus element unit tests.

- [x] I have disclosed the level of AI assistance used: **majority of
  implementation** — designed, implemented, tested, and rendered with Claude Code
  via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Unit tests added:** `apps/prairielearn/elements/pl-image-capture/pl_image_capture_test.py`
drives `parse() → render()` end-to-end:
- `test_required_blank_submission_shows_invalid_badge` — **fails on the base
  branch** (no badge), **passes with this change**.
- `test_valid_submission_has_no_invalid_badge`, `test_allow_blank_missing_image_has_no_invalid_badge`,
  `test_question_panel_without_error_has_no_invalid_badge` — guard the no-badge cases.

**Manual verification:** the before/after above are **real instructor-preview
renders** of the bundled `element/imageCapture` example question, submitted blank —
0 badges on the base branch, the red "Invalid" badge with this change.
