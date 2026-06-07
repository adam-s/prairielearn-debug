<!--
Part I (already-resolved) path: this journey files a fork ISSUE only (close-suggestion),
NOT a PR. The reported bug does not reproduce on current master — there is no production
code to change. This file is kept as a record and as the body for an OPTIONAL,
regression-only PR if the user wants the empty-save guard locked in.
-->

# Optional regression test — issue #6153 (no production change)

**Upstream issue:** [`PrairieLearn/PrairieLearn#6153`](https://github.com/PrairieLearn/PrairieLearn/issues/6153)

This is **not a bug fix** — issue #6153 (large-JSON file editor data loss) is already
resolved on master (see the companion close-suggestion issue
[adam-s/PrairieLearn#53](https://github.com/adam-s/PrairieLearn/issues/53) for the full
empirical proof). This optional PR only adds a regression guard so the resolving
mechanism can't silently regress.

## Change
`apps/prairielearn/src/tests/fileEditor.test.ts` — one assertion in `verifyEdit`
(which runs across every editor render in the suite):

```ts
it('save button should be disabled on initial render (empty-save guard)', function () {
  const saveButton = locals.$('#file-editor-save-button');
  assert.lengthOf(saveButton, 1);
  assert.property(saveButton[0].attribs, 'disabled');
});
```

## Why it's correct / what it guards
The data-loss class of bug (issue #6153) was: a not-yet-initialized editor (slow load on
a very large file) could submit an empty `file_edit_contents` and overwrite the file with
nothing. The current code prevents this by rendering `#file-editor-save-button` with the
`disabled` attribute; the client enables it only after a real change is registered, by
which point the hidden input already holds the full file. This test asserts that guard.

## Proof (red ↔ green)
- **Green on master:** `fileEditor.test.ts` → 1408 passed.
- **Red when toggled off:** removing `disabled` from the save button in
  `instructorFileEditor.html.ts` → 90 failed (all this assertion). Restored → green.

## Blast radius
Test-only; no production code touched. Runs inside the existing `verifyEdit` helper, so
it adds one expectation per existing editor render across `.json` / `.html` / `.py` edits
— no new fixtures, no new course, no new network.
