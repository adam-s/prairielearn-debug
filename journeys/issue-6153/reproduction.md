# issue-6153: Large JSON file causes poor in-browser editor experience

Source: https://github.com/PrairieLearn/PrairieLearn/issues/6153 (OPEN, label: needs info)

## Problem
A 3300-line `infoAssessment.json` (~1000 questions) in the in-browser instructor file
editor: (a) the editor takes a long time to load, and (b) per @BenjaminCosman,
"attempting to make and save any change through the web interface causes it to delete
the whole file (and commit that deletion to github)" — i.e. DATA LOSS.

## Reproduce (on current upstream master, e21c3f14)
1. Put a large `infoAssessment.json` (~1000 questions, ~5000 lines, ~112 KB) in a
   non-example course (testCourse). (exampleCourse blocks the file editor → 403.)
2. Open it in the instructor file editor:
   `/pl/course_instance/<ci>/instructor/assessment/<a>/file_edit/<path>`
3. Wait for Ace to render, edit (type one character at the top), click Save.
4. Inspect the file on disk and the reloaded editor.

## Expected vs Actual
- Expected (2022 bug): editor slow/empty; saving writes an empty file → data loss.
- Actual (current master): editor renders the full file in ~2.4-3.3 s; the save
  button is `disabled` until a real change is registered; the hidden form field always
  holds the full file; after save the on-disk file is intact (+1 byte for the typed
  char) — NO data loss. The bug DOES NOT REPRODUCE.

## Root-cause hypothesis -> finding
- Hypothesis: frontend (editor init) + server save handler. The 2022 editor submitted
  whatever was in the hidden `file_edit_contents` input, and the old client
  (`instructorFileEditorClient.js`) enabled the save button by comparing a hash of
  `editor.getValue()` to `origHash`. If the editor had not initialized (slow load on a
  huge file), `getValue()` was empty -> hash != origHash -> the button was ENABLED with
  empty content -> the server wrote an empty file (old `editors.js` `writeFile` had no
  empty-content guard) -> the deletion got committed to git.
- Resolution on master: the save button is now rendered `disabled` by default in the
  server HTML, and the client enables it only after `onChange` confirms the editor's
  value differs from the on-disk content - by which point `setEditorContents` has
  already synced the full file into the hidden input. An uninitialized/slow editor can
  no longer submit an empty save.

Ring-0 suspect file(s):
- `apps/prairielearn/src/pages/instructorFileEditor/instructorFileEditor.html.ts`
  (the `#file-editor-save-button ... disabled` guard)
- `apps/prairielearn/assets/scripts/instructorFileEditorClient.tsx`
  (`setEditorContents` -> `syncFileToHiddenInput`; `checkDiff` enable-on-change)

## Outcome
ALREADY-RESOLVED on current master -> Part I close-suggestion (fork ISSUE, no PR), with
empirical before/after and a behavior test proven red<->green by toggling the resolving
`disabled` attribute.
