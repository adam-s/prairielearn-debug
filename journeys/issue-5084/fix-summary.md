# issue-5084 — Add a delete button for folders in the instructor file browser

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/5084 (OPEN since 2021-11-10, no PR)

## Outcome: FIXED (feature implemented, smallest-sufficient mirror)

## Classification (bug-vs-feature decision)
Missing UI capability. Took the **implement** path — not the defer-to-enhancement-issue
path — because the backend already fully supports directory deletion and the gap is a
small, safe UI mirror of the existing file-delete idiom:

- `FileDeleteEditor.write()` (apps/prairielearn/src/lib/editors.ts:2117) already calls
  `fs.remove(deletePath)` — fs-extra's `remove` deletes a directory **recursively**.
- The POST `delete_file` action (instructorFileBrowser.ts:86) already operates on an
  arbitrary path; its own comment notes nothing restricts it to files.
- `FileDeleteEditor.assertCanEdit()` already enforces the safety boundary (path must be
  inside `rootPath`, must not be inside any `invalidRootPaths` entry).
- The git-commit / serverJob flow is shared and path-agnostic.

So **no new endpoint, editor, permission, or recursive-delete machinery** was needed —
only the UI was missing. The fix renders the existing delete control on directory rows.

## Root cause of the gap
`apps/prairielearn/src/components/FileBrowser.tsx`:
- `browseDirectory()` built `DirectoryEntryDirectory` without a `canDelete` field.
- `DirectoryBrowserBody` rendered each directory row as a single `colspan="2"` name
  cell with **no actions column** — while file rows render Edit/Upload/Download/Rename/Delete.

## The fix (2 files, +43/-10 in the component)
`apps/prairielearn/src/components/FileBrowser.tsx`:
1. Added `canDelete: boolean` to the `DirectoryEntryDirectory` interface.
2. `browseDirectory()` computes `canDelete = canView && movable && paths.hasEditPermission`
   for directories — the same containment rule files use (`canView` already encodes
   "not inside an invalidRootPath"; `movable` excludes `cannotMove` protected paths).
3. `DirectoryBrowserBody` renders directory rows with a name cell + an actions cell
   containing a **Delete** button (`data-testid="delete-directory-button"`) that reuses
   the existing `FileDeleteForm` (same confirmation popover) and `delete_file` action —
   single source of truth, disabled when `!canDelete`.

No change to the route or the editor — they already handle directories.

## Empirical evidence
- BEFORE (screenshots/01-file-browser.jpg): folder rows show only the name, no controls
  — matches the 2021 issue screenshot exactly. File rows have Delete.
- AFTER (screenshots-after-fix/01-file-browser.jpg): every folder row has a Delete
  button; (03-folder-delete-confirm.jpg) clicking it opens "Are you sure you want to
  delete clientFilesCourse?" with Cancel/Delete.
- Playwright scenario: RED before fix (delete-directory-button count 0), GREEN after.

## Red-team (siblings in the same class — all via the live route)
| Case | Result |
|---|---|
| Delete EMPTY folder | deleted + committed (job: write→sync, no error) |
| Delete NON-EMPTY NESTED folder | deleted recursively + committed |
| Cancel (no POST) | folder remains (no-op) |
| Forced delete of protected dir `questions` (invalidRootPath) | rejected (HTTP 500 from assertCanEdit), not deleted |
| Forced delete of protected dir `courseInstances` | rejected, not deleted |
| Forced path traversal `../` outside course root | rejected, nothing deleted |
| Protected dirs in UI | Delete button rendered `disabled` (canView=false → canDelete=false) |

These match file-delete behavior exactly (shared `FileDeleteEditor` + guards).

Note: in the harness, testCourse must be a git repo for the commit flow to complete
(both file AND folder deletes hit `edit_error` otherwise — environmental, identical for
both). Opened that gate (git init + origin) to prove end-to-end deletion; PL's own
fileEditor.test.ts uses a proper git fixture, so the regression test proves it there.

## Regression test (RED→GREEN)
`apps/prairielearn/src/tests/fileEditor.test.ts` — added a `testDeleteDirectory` helper
and a "Directories" block in `doFiles` (runs across all 5 file-browser contexts):
creates a non-empty directory, then deletes it via its delete-directory-button.
- On the FIX: all 1413 tests pass.
- On BASE (FileBrowser reverted): 18 failures — the deciding one is
  `row.find('button[data-testid="delete-directory-button"]')` → `length 0` (the button
  doesn't exist). Proves the test catches the bug.

## Blast radius (bounded)
- `FileBrowser` has exactly **two** consumers: `instructorFileBrowser` (changed; fully
  covered by fileEditor.test.ts) and `publicQuestionFileBrowser` (uses `isReadOnly: true`
  → the new dir actions render `''`; unaffected by construction).
- Only two test files touch `/file_view`: fileEditor.test.ts (green on fix) and
  accessibility/index.test.ts (explicitly **skips** `/file_view/*`; also times out in
  its beforeAll hook identically on base — pre-existing/environmental, not ours).
- File rows are byte-for-byte unchanged; only directory rows gained an actions cell.

## Neighbor triage
- fileEditor.test.ts: GREEN (1413/1413) on fix.
- accessibility/index.test.ts: beforeAll hook timeout on BOTH base and fix
  (environmental under the memory-capped 2-worker run); it skips /file_view anyway.

## DB / query impact: none (no SQL changed).

## Double-up: no competing open PR (verified via GraphQL timeline + PR search).
