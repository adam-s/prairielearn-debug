### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#5084`](https://github.com/PrairieLearn/PrairieLearn/issues/5084)

**Summary:** The instructor web file browser can delete files but provides no way to delete a folder (directory) within a course's files.

**Affected area:** instructor → Course files (and instance / assessment / question file browsers) — `instructorFileBrowser`.

**Steps to reproduce:**
1. As a course Editor, open the file browser for an editable course (e.g. Course files): `/pl/course/:id/course_admin/file_view`.
2. Note that each **file** row has Edit / Upload / Download / Rename / Delete controls.
3. Note that each **folder** row shows only the folder name — no actions, no way to delete it.

**PrairieLearn URL (if applicable):** `/pl/course/:id/course_admin/file_view`

**Expected:** A folder row offers a Delete control (with a confirmation step), like a file row does, and deleting it commits the removal — so instructors can remove folders without dropping to git.

**Actual:** Folders cannot be deleted through the web UI; only files can.

**Environment:** Reproduced on current `master` (commit `e21c3f14`) · persona: instructor (course Editor) · Chromium.

---

A fix is proposed in the linked pull request.
