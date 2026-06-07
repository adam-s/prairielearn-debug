### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#13380`](https://github.com/PrairieLearn/PrairieLearn/issues/13380)

**Summary:** When an instructor edits course content and the `git push` to the course's remote fails (GitHub outage / rejected push / network error), PrairieLearn does not clearly tell the instructor what happened — it shows a generic "the file edit did not complete successfully" with no indication that GitHub was the problem or that their change was reset to the remote version, leaving them unsure whether to keep editing.

**Affected area:** instructor → any course-content edit (file editor, question/assessment/course-instance settings) when `fileEditorUseGit` is on (production).

**Steps to reproduce:**
1. Configure a course whose git remote rejects pushes (e.g. a `pre-receive` hook that exits non-zero, emulating a GitHub outage).
2. As an instructor, edit a file (e.g. `infoCourse.json`) and save.
3. Observe the edit-failure surface.

**PrairieLearn URL (if applicable):** `/pl/course/:id/edit_error/:job_sequence_id` (and the file editor save banner).

**Expected:** A deterministic, predictable outcome that tells the instructor the push to GitHub failed, that their change was not saved, and that the local copy was reset to the version on GitHub (so they can retry once GitHub is reachable).

**Actual (on current `master`):**
- The data state is already consistent — the local repo, DB `commit_hash`, and `origin/<branch>` all agree and the edit is discarded (the older "kept-but-unpushed local commit that a later edit discards" no longer reproduces).
- But the failure is collapsed into the generic `save_failed` outcome, so the instructor only sees *"The file edit did not complete successfully. Please go back and try again."* — indistinguishable from a write/validation error. (The file editor code even says *"We ignore that case in the UI."*) This is the residual source of the reported confusion.

**Environment:** reproduced on `master` (base `e21c3f14…`) via PrairieLearn's own vitest harness with a push-rejecting `pre-receive` hook · persona: instructor · empirical before/after captured.
