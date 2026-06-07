# Fix summary — issue-5902

**Issue:** [PrairieLearn/PrairieLearn#5902](https://github.com/PrairieLearn/PrairieLearn/issues/5902) — "Invalid" responses should be identified beside the question (not only in the submitted answer panel).

**Outcome:** FIXED + fork PR. Two elements brought into line with the already-fixed siblings.

## Scope decision
The issue is a checklist; most items were already resolved on master (text inputs via PR #7934 + maintainer comment; pl-file-upload; pl-order-blocks via merged PR #14665, confirmed by reading its `{{#parse-error}}` blocks). The remaining unchecked **and empirically defective** elements on `e21c3f14` were **pl-file-editor** and **pl-rich-text-editor**. Fixed both — fixing only one would re-create the very cross-element inconsistency the issue is about (red-team: a sibling in the same class still fails).

## Root cause
`pl-file-editor` / `pl-rich-text-editor` recorded format errors only under the shared `_files` key (`pl.add_files_format_error`), surfaced by the submission panel. They never set the per-element `data["format_errors"][answer_name]`, never passed `parse_error` to render, and had no `{{#parse_error}}` mustache block — so no indicator rendered beside the input. The sibling `pl-file-upload` already did all three; the fix mirrors that exact idiom.

## Fix
Per element: a module-local `add_format_error(answer_name, data, msg)` that records the error under both `_files` (submission panel) and `answer_name` (beside-input badge); `render()` passes `"parse_error": "<br>".join(data["format_errors"].get(answer_name, []))`; the `.mustache` gains the standard "Invalid"+"More info…" badge block (gated to the question panel for rich-text, whose render also handles the submission panel).

Files:
- `apps/prairielearn/elements/pl-file-editor/pl-file-editor.py` + `.mustache`
- `apps/prairielearn/elements/pl-rich-text-editor/pl-rich-text-editor.py` + `.mustache`
- tests: `pl-file-editor_test.py` (new), `pl-rich-text-editor_test.py` (added cases)

## Evidence
- Browser repro (host Playwright, `/pl/course/1/question/121/preview`, empty Save): before `BADGE_INFO` = file-upload true, file-editor false, rich-text false; after = all true.
- Before/after card screenshots for both fixed elements (+ file-upload control) under `/tmp/prairielearn-debug/issue-5902/screenshots/card-*.jpg`.
- Slice red-team (parse()+render() direct): invalid→badge, valid→no badge, allow-blank-empty→no badge, for both elements; format_errors carries both `_files` and the per-element key.
- Regression tests RED→GREEN: with the per-element error toggled off, exactly the two invalid-badge tests fail; restored → 17 pass. Full Python element suite 794 pass. `fileEditor.test.ts` (adjacent TS feature) green.

## Double-up / comparison
No open PR for these two elements. The merged PR #14665 applied the *same idea* to a different element (pl-order-blocks); this PR applies the established idiom to the remaining two. Noted in the PR.

## Generalize candidate
See the reflection at the end of the journey transcript — leaning toward "no change" (existing rules already cover mirror-the-sibling-idiom and red-team-siblings).
