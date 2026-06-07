# issue-5084: need to add a delete button for folders

Source: https://github.com/PrairieLearn/PrairieLearn/issues/5084 (OPEN, no PR)

## Problem
The instructor web file browser lets an Editor delete *files* (Edit / Upload /
Download / Rename / **Delete** controls per file row) but offers **no way to
delete a folder/directory**. Directory rows in the browser render only the
folder name — no actions column at all. To remove a folder, instructors must
edit the course's git repo outside PrairieLearn.

## Classification: feature gap, small-safe-mirror — IMPLEMENT
This is a missing UI capability, not a logic bug. Crucially, the backend
**already supports** deleting a directory:
- `FileDeleteEditor.write()` (apps/prairielearn/src/lib/editors.ts) calls
  `fs.remove(this.deletePath)` — fs-extra's `remove` is `rm -rf`, so it deletes
  a directory (recursively) just as readily as a file.
- The POST `delete_file` action in instructorFileBrowser.ts already operates on
  an arbitrary path. Its own comment says: *"All actions are meant to do things
  to files and not to directories ... However, nowhere do we check that it is
  actually being applied to a file and not to a directory."*
- `FileDeleteEditor.assertCanEdit()` already enforces the safety boundary:
  the path must be inside `container.rootPath` and must **not** be inside any
  `invalidRootPaths` entry (`.git`, `questions`, `courseInstances`, …).
- The git-commit / serverJob flow is shared and path-agnostic.

So no new endpoint, editor, permission, or recursive-delete machinery is
needed. The only gap is the **UI**: directory rows don't render a Delete
control. The smallest sufficient fix mirrors the existing file-delete idiom
(same `FileDeleteForm`, same `delete_file` action, same confirmation popover)
onto directory rows, with `canDelete` computed for a directory exactly as the
established containment rule dictates (Editor permission AND the directory is
not an `invalidRootPath`).

## Reproduce
1. Boot PL (dev). testCourse is auto-loaded and is editable (not the read-only
   example course).
2. As an instructor (course Editor), open the course_admin file browser of
   testCourse: `/pl/course/<testCourseId>/course_admin/file_view`.
3. Observe: file rows (e.g. `infoCourse.json`, `README.md`) have a Delete
   button; directory rows (e.g. `clientFilesCourse`, `questions`) have **none**.

## Expected vs Actual
- Expected: a directory row offers a Delete control (with confirmation), like a
  file row does, and deleting commits the removal.
- Actual: directory rows have no actions; folders cannot be deleted via the web UI.

## Root-cause hypothesis
Frontend (server-rendered Preact/HTML component) omission.
Ring-0 suspect file: `apps/prairielearn/src/components/FileBrowser.tsx`
  - `DirectoryBrowserBody` → `directoryListings.dirs.map(...)` renders dir rows
    with only a name cell (`colspan="2"`), no actions.
  - `browseDirectory()` builds `DirectoryEntryDirectory` without the
    `canDelete`/`dir` fields that file entries carry.
Boundary (ring 1): `apps/prairielearn/src/pages/instructorFileBrowser/instructorFileBrowser.ts`
  `delete_file` action (already path-agnostic) + `FileDeleteEditor`
  (already recursive-capable) — reused unchanged.
