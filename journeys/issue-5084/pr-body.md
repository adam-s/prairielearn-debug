# Description

**What this adds:** a Delete control on folder (directory) rows in the instructor file browser, so instructors can delete a folder from the web UI — not just files.

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5084/evidence-assets/before-folders-no-delete.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5084/evidence-assets/after-folders-have-delete.jpg) |
| *Folder rows (`clientFilesCourse`, `questions`, …) show only the name — no way to delete a folder.* | *Each folder row now has a Delete button, mirroring the file rows.* |

The Delete button reuses the existing file-delete confirmation popover:

![confirm](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-5084/evidence-assets/after-folder-delete-confirm.jpg)
*"Are you sure you want to delete clientFilesCourse?" — the same `FileDeleteForm` files already use.*

**Upstream issue:** [`PrairieLearn/PrairieLearn#5084`](https://github.com/PrairieLearn/PrairieLearn/issues/5084)
closes #124

**Root cause of the gap:** in `apps/prairielearn/src/components/FileBrowser.tsx`, `DirectoryBrowserBody` rendered each directory row as a single `colspan="2"` name cell with no actions column, and `browseDirectory()` built the directory entry without a `canDelete` field. The backend already supported it: `FileDeleteEditor.write()` calls `fs.remove()` (recursive), the `delete_file` route action is path-agnostic, and `FileDeleteEditor.assertCanEdit()` already enforces the path bounds — only the UI was missing.

**The change (before → after):**

```ts
// before — directory rows had no actions; the entry had no canDelete
<td colspan="2">
  <i class="fa fa-folder"></i>
  ${d.canView ? html`<a ...>${d.name}</a>` : html`<span>${d.name}</span>`}
</td>

// after — a name cell + an actions cell with a Delete button that reuses the
// existing FileDeleteForm + `delete_file` action (single source of truth)
<td class="align-middle"> ...name... </td>
<td class="align-middle">
  ${isReadOnly ? '' : html`
    <button ... data-bs-content="${escapeHtml(FileDeleteForm({ file: d, csrfToken }))}"
            data-testid="delete-directory-button" ${d.canDelete ? '' : 'disabled'}>
      <i class="far fa-trash-alt"></i><span>Delete</span>
    </button>`}
</td>

// canDelete for a directory uses the SAME containment rule files use:
canDelete: canView && movable && paths.hasEditPermission,
//   canView  = not inside an invalidRootPath (e.g. questions, courseInstances, .git)
//   movable  = not a cannotMove protected path
```

**Why this is correct:**
- The deletion path is unchanged and already directory-capable: `delete_file` → `FileDeleteEditor` → `fs.remove()` removes a directory (recursively) the same way it removes a file, then commits via the shared server-job flow.
- `canDelete` reuses the file rows' exact gate, expressed via `canView` (which already means "not inside an `invalidRootPath`"), so a folder you cannot enter is also one you cannot delete — and `FileDeleteEditor.assertCanEdit()` re-checks the same bounds server-side (defense in depth).

**Regression check (blast radius):**
- **Changed symbol(s):** `DirectoryEntryDirectory` (added `canDelete`), `browseDirectory()` (computes it), `DirectoryBrowserBody` (renders the button). All three live in `FileBrowser.tsx`. `FileBrowser` has exactly two consumers: `instructorFileBrowser` (this page) and `publicQuestionFileBrowser`, which calls `createFileBrowser({ isReadOnly: true })` — the new actions render `''` under `isReadOnly`, so the public read-only view is unchanged.
- **Unchanged behavior:** file rows are untouched (byte-for-byte); only directory rows gained an actions cell. The `delete_file` route action and `FileDeleteEditor` are unchanged.
- **Not touched:** the route handler and editor — they already accept any path; no need to special-case directories.
- **Red-team (siblings in the same class), exercised against the live route:** delete an empty folder → removed + committed; delete a non-empty nested folder → removed recursively + committed; cancel → no-op; force-delete a protected dir (`questions`, `courseInstances`) → rejected server-side, not deleted; force a `../` traversal outside the course root → rejected; protected dirs render the Delete button `disabled`. Each matches the existing file-delete behavior.

**Alternatives considered:**
- A separate `delete_directory` action + `DirectoryDeleteEditor` — rejected as redundant: `delete_file`/`FileDeleteEditor` already handle directories correctly, and a parallel path would duplicate the confirmation, server-job, and bounds-checking logic (two sources of truth).

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, implemented, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Reproduction (before the change):** open an editable course's file browser as an Editor — file rows have a Delete button, folder rows have none (see Before screenshot).

**Regression test added:** `apps/prairielearn/src/tests/fileEditor.test.ts` — a `testDeleteDirectory` helper plus a "Directories" block in `doFiles` (runs across all five file-browser contexts: course, course-through-instance, instance, assessment, question). It creates a non-empty directory and deletes it via its `delete-directory-button`, then asserts the directory and its contents are gone. Fails on the base branch (the button doesn't exist → `delete-directory-button` resolves to 0 elements), passes with this change.
Run it: `pnpm test apps/prairielearn/src/tests/fileEditor.test.ts`

**Neighbors:** the full `fileEditor.test.ts` suite passes (file upload/edit/rename/delete unchanged). `publicQuestionFileBrowser` is read-only and unaffected.

**Manual verification:** as a course Editor, open `/pl/course/:id/course_admin/file_view`, click Delete on a folder row, confirm — the folder is removed and the change is committed (see After screenshots).
