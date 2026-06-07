### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#6153`](https://github.com/PrairieLearn/PrairieLearn/issues/6153) — *"Large JSON file causes poor in-browser editor experience"* (still OPEN, label: needs info)

**Summary:** Appears resolved on master. A very large `infoAssessment.json` in the instructor in-browser file editor no longer loads catastrophically slowly, and saving an edit no longer overwrites the file with an empty one (the reported data loss). Filed as a close-suggestion with an empirical repro on current master.

**Affected area:** instructor → file editor (`instructorFileEditor`) on a large `infoAssessment.json`.

### What the upstream issue reported (2022)
A 3300-line / ~1000-question `infoAssessment.json`: the editor took a long time to load, and (quoting @BenjaminCosman) *"attempting to make and save any change through the web interface causes it to delete the whole file (and commit that deletion to github)"* — i.e. data loss.

### Reproduced on current master (`e21c3f14`)
1. Generated a ~1000-question, **5015-line, ~112 KB** `infoAssessment.json` (larger than the reported file) in a non-example course. (exampleCourse blocks the editor with a 403, so a regular course is required.)
2. Opened it in the real Ace editor: `/pl/course_instance/<ci>/instructor/assessment/<a>/file_edit/<path>`.
3. Typed one character at the top and clicked **Save**.
4. Inspected the on-disk file and the reloaded editor.

**Expected (2022 bug):** slow/empty editor; saving writes an empty file → data loss.

**Actual (current master):** the bug **does not reproduce**.

| Measurement | Result |
|---|---|
| Editor load (nav → full content rendered) | **~2.4–3.3 s** for 5015 lines / 112 KB |
| Hidden `file_edit_contents` after load | full file (149308 b64 chars) — **not empty** |
| Save button on initial render | **`disabled`** |
| On-disk file after Save | 5015 lines, **111981 bytes** (was 111980 — +1 for the typed char). **Not emptied/truncated** |

**Environment:** upstream master `e21c3f14`; persona: instructor (course editor); Chromium.

### Evidence (before/after)
Editor renders the full large file:

![editor loaded](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-6153/evidence-assets/01-editor-loaded.jpg)

After Save — "File was saved", file intact on reload (the red "Sync error" banner is only a benign *duplicate-QID* warning from the synthetic repro file — it is **not** data loss):

![after save](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-6153/evidence-assets/03-after-save.jpg)

![after save reloaded](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-6153/evidence-assets/04-after-save-reloaded.jpg)

### Why it was a bug then, and why it is fixed now
- **Then:** the old client (`instructorFileEditorClient.js`) enabled the save button by hashing `editor.getValue()` and comparing to `origHash`. On a slow load of a huge file the editor had not initialized, so `getValue()` returned empty → the hash differed from `origHash` → the button was **enabled** while the hidden `file_edit_contents` field was empty. The old server `editors.js` write had no empty-content guard, so it wrote an empty file and committed the deletion.
- **Now:** `instructorFileEditor.html.ts` renders `#file-editor-save-button` with the **`disabled`** attribute, and the client enables it only after `onChange` confirms a real diff from disk — by which point `setEditorContents` → `syncFileToHiddenInput` has already populated the hidden input with the full file. A not-yet-initialized editor can no longer submit an empty save.
- Resolving change: **"Modernize instructor file editor page" (#10233)**, preserved by the later tsx port (#13267).

### Behavior test (proven red ↔ green)
Added a guard assertion to `apps/prairielearn/src/tests/fileEditor.test.ts` (in `verifyEdit`, which runs across every editor render in the suite):

```ts
it('save button should be disabled on initial render (empty-save guard)', function () {
  const saveButton = locals.$('#file-editor-save-button');
  assert.lengthOf(saveButton, 1);
  assert.property(saveButton[0].attribs, 'disabled');
});
```

- **Green on master:** full `fileEditor.test.ts` → **1408 passed**.
- **Red when the fix is toggled off:** removing `disabled` from the save button in `instructorFileEditor.html.ts` → **90 failed**, all the new assertion (`AssertionError: expected { id: 'file-editor-save-button', … } to have property 'disabled'`). Restoring → green. This pins the exact resolving mechanism.

### Suggested action
This issue appears safe to **close as resolved**. If maintainers want the empty-save guard locked in against regression, the small test assertion above is available.
