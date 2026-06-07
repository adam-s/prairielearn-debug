# Description

**What this fixes:** When a submission to `pl-file-editor` or `pl-rich-text-editor` is invalid/ungradable (e.g. a required file left empty), an "Invalid" badge now appears **beside the input** in the question panel, matching `pl-file-upload` and the other input elements — not only in the submitted-answer panel.

### pl-file-editor

| Before | After |
| --- | --- |
| ![file-editor before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5902/evidence-assets/card-file-editor-before-fix.jpg) | ![file-editor after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5902/evidence-assets/card-file-editor-after-fix.jpg) |
| *No indicator beside the editor on an invalid submission.* | *"Invalid" badge + "More info…" beside the editor.* |

### pl-rich-text-editor

| Before | After |
| --- | --- |
| ![rich-text before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5902/evidence-assets/card-rich-text-before-fix.jpg) | ![rich-text after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5902/evidence-assets/card-rich-text-after-fix.jpg) |
| *No indicator beside the editor on an invalid submission.* | *"Invalid" badge + "More info…" beside the editor.* |

The sibling `pl-file-upload` already renders this badge and is unchanged — it is the control in the repro and the idiom this PR mirrors:

![file-upload (already correct)](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5902/evidence-assets/card-file-upload-before-fix.jpg)

**Upstream issue:** [`PrairieLearn/PrairieLearn#5902`](https://github.com/PrairieLearn/PrairieLearn/issues/5902)

**Root cause:** Both elements record a format error only under the shared `_files` key via `pl.add_files_format_error` — which the submission panel surfaces — but never set the per-element `data["format_errors"][answer_name]`, their `render()` never passes a `parse_error`, and their `.mustache` has no badge block. So nothing renders beside the input. `pl-file-upload` already does all three (`apps/prairielearn/elements/pl-file-upload/pl-file-upload.py:100`, `:209`, and the `{{#parse_error}}` block in its mustache).

**The change (before → after)** — mirrors `pl-file-upload`'s `add_format_error`:

```python
# before — error recorded only for the submission panel
pl.add_files_format_error(data, f"No submitted answer for {file_name}")

# after — a small helper records it for BOTH the submission panel ("_files")
# and this element (answer_name), so it can also render beside the input
def add_format_error(answer_name, data, error_string):
    pl.add_files_format_error(data, error_string)
    if answer_name not in data["format_errors"]:
        data["format_errors"][answer_name] = []
    data["format_errors"][answer_name].append(error_string)

add_format_error(answer_name, data, f"No submitted answer for {file_name}")
```

`render()` then passes `"parse_error": "<br>".join(data["format_errors"].get(answer_name, []))`, and the mustache gains a `{{#parse_error}}` "Invalid" badge with a "More info…" popover (same markup as `pl-string-input` / `pl-order-blocks` / `pl-file-upload`). For `pl-rich-text-editor` the badge is gated to the question panel (`{{#question}}`) so the read-only submission render is unaffected.

**Why this is correct:**
- The format error already exists at parse time (that is why the submission panel shows it); we only also surface it where the input is. Same data, additional render site — no grading or parsing behavior changes.
- It reuses the established badge markup, so styling/accessibility match the elements already fixed under this issue.
- The error is recorded under both keys (single source of truth via the helper), so the submission panel and the new beside-input badge can never disagree.

**Regression check (blast radius):**
- **Changed symbols:** `parse()` and `render()` in `pl-file-editor.py` and `pl-rich-text-editor.py` (via a new module-local `add_format_error`), plus a `{{#parse_error}}` block in each `.mustache`. These elements are rendered only through the standard question pipeline; no other module calls them.
- **Unchanged behavior — verified by running parse()+render() directly (slice):** a **valid** submission produces no format error and no badge; an **allow-blank + empty** submission is valid (no badge). Only the invalid case shows the badge.
- **Not touched:** the `_files` submission-panel error path is unchanged (the helper still calls `pl.add_files_format_error`); `pl-file-upload` and the other already-fixed elements are untouched; `pl-rich-text-editor`'s client-side word-count hint (`rte-invalid`) is a separate live-validation concern and is left as-is.
- **Red-team (siblings in the same class):** exercised both elements for invalid-empty / valid / allow-blank-empty — none re-create the failure, and the valid path shows no false-positive badge.
- **No SQL/query changes** — pure Python render/parse; no query-performance impact.

**Alternatives considered:**
- Extract the badge markup into a shared chevron partial (as a `TODO` in `pl-order-blocks.mustache` suggests). Deferred: elements don't currently share partials, so a per-element block keeps this change small and consistent with how the already-fixed elements do it.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the fix):** open a question with all three elements, submit empty; only `pl-file-upload` showed an "Invalid" badge beside its input (`pl-file-editor` / `pl-rich-text-editor` showed nothing) — confirmed in the harness (`hasBadge` false for both before, true for all three after) and in the before/after screenshots above.

**Regression tests added:**
- `apps/prairielearn/elements/pl-file-editor/pl-file-editor_test.py`
- `apps/prairielearn/elements/pl-rich-text-editor/pl-rich-text-editor_test.py` (added cases)

Each asserts the badge is present on an invalid submission and absent on valid / allow-blank submissions. They **fail on the base behavior** (verified by toggling off the per-element error: exactly the two `test_invalid_submission_shows_badge_beside_input` cases go red) and **pass with this change**.

**Neighbors:** full Python element suite green (794 passed); `src/tests/fileEditor.test.ts` green (instructor file-editor feature — unrelated, but adjacent by name).

**Manual verification:** as instructor, open a question's preview with these elements, click Save with empty inputs → the "Invalid" badge appears beside each editor; click "More info…" for the format-error detail.
