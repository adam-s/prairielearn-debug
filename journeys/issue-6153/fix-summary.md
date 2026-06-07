# Fix summary — issue #6153 (ALREADY RESOLVED on master)

**Issue:** https://github.com/PrairieLearn/PrairieLearn/issues/6153 — "Large JSON file
causes poor in-browser editor experience" (OPEN, label: needs info).

**Outcome:** ALREADY-RESOLVED on current upstream master (`e21c3f14`). Filed as a
Part I close-suggestion fork ISSUE (no PR). The reported data-loss no longer occurs.

## What the issue reported (2022)
A 3300-line / ~1000-question `infoAssessment.json` in the in-browser file editor:
the editor loaded slowly and "attempting to make and save any change ... causes it to
delete the whole file (and commit that deletion to github)" — i.e. data loss.

## Empirical evidence on current master
Repro: generated a ~1000-question, 5015-line, ~112 KB `infoAssessment.json` in
testCourse, opened the real Ace editor in the browser, edited, and saved.

| Step | Measurement |
|---|---|
| Editor load (nav -> full content rendered) | ~2.4-3.3 s (5015 lines / 112 KB) |
| Hidden `file_edit_contents` after load | 149308 b64 chars (full file) — NOT empty |
| Save button on initial render | `disabled` |
| Hidden input after a 1-char edit | still full (+ the edit) |
| On-disk file after Save | 5015 lines, 111981 bytes (was 111980 — +1 for the typed char). NOT emptied/truncated |

Screenshots (`/tmp/prairielearn-debug/issue-6153/screenshots/`):
- `01-editor-loaded.jpg` — full large file rendered in the editor.
- `03-after-save.jpg` / `04-after-save-reloaded.jpg` — "File was saved" + full file
  intact on reload. (The "Sync error" banner is only the benign duplicate-QID warning
  from the synthetic repro file; it is NOT data loss.)

## Why it was a bug then, and why it is fixed now
- **Then:** the old client (`instructorFileEditorClient.js`) enabled the save button by
  hashing `editor.getValue()` and comparing to `origHash`. On a slow/large load the
  editor had not initialized, so `getValue()` returned empty -> hash != origHash -> the
  button was ENABLED while the hidden `file_edit_contents` was empty. The server's old
  `editors.js` write had no empty-content guard, so it wrote an empty file and committed
  the deletion.
- **Now:** `instructorFileEditor.html.ts` renders `#file-editor-save-button` with the
  `disabled` attribute, and the client enables it only after `onChange` confirms a real
  diff from disk — by which point `setEditorContents` -> `syncFileToHiddenInput` has
  already put the full file in the hidden input. A not-yet-initialized editor cannot
  submit an empty save.
- Resolving change: "Modernize instructor file editor page" (#10233, 2024), kept by the
  later tsx port (#13267).

## Behavior test (red <-> green), PL idiom
Added to `apps/prairielearn/src/tests/fileEditor.test.ts` (in `verifyEdit`, which runs
across every editor render in the suite):

```ts
it('save button should be disabled on initial render (empty-save guard)', function () {
  const saveButton = locals.$('#file-editor-save-button');
  assert.lengthOf(saveButton, 1);
  assert.property(saveButton[0].attribs, 'disabled');
});
```

- GREEN on master: full `fileEditor.test.ts` = **1408 passed**.
- RED by toggling the resolving line (removed `disabled` from the save button in
  `instructorFileEditor.html.ts`): **90 failed** — all the new guard assertion,
  `AssertionError: expected { id: 'file-editor-save-button', ... } to have property
  'disabled'`. Restored -> green again. This pins the exact resolving mechanism.

## Red-team (siblings in the same class)
- Small JSON, non-JSON files (question.html, server.py): the guard is file-type
  agnostic — the suite's existing edits over `.html`/`.py`/`.json` all assert the
  disabled-on-render guard and pass.
- Larger file than reported (5015 lines vs 3300): still loads in seconds and saves
  without truncation.

## Files
- (proof only, not a fix) `apps/prairielearn/src/tests/fileEditor.test.ts` — +1 guard
  assertion in `verifyEdit`.
- No production code changed (already resolved upstream).
