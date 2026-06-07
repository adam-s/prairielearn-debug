# issue-13380: Improve reliability when git push fails

Source: https://github.com/PrairieLearn/PrairieLearn/issues/13380 (OPEN, no PR)

## Problem
When an instructor edits course content through the UI, PrairieLearn writes + commits
locally and pushes to the course's git remote. If the `git push` fails (GitHub outage,
rejected push, network error), the reporter observed an inconsistent/confusing state:
"the single change was honoured while the push failed, but a following change would
discard the previous change and start with the pushed version."

## Reproduce (empirical, via PL's own test harness)
1. `createCourseRepoFixture` → real origin/live git repos; `updateCourseRepository`.
2. Install a `pre-receive` hook in the origin that `exit 1`s → every push is rejected.
3. Run a `FileModifyEditor` edit (`config.fileEditorUseGit = true`).
4. Observe: local HEAD, `origin/branch`, DB `commit_hash`, disk contents, job outcome.

## Expected vs Actual
- Expected (issue's ask): the failed-push outcome is deterministic, self-consistent,
  and clearly communicated so the instructor knows whether to proceed.
- Actual on CURRENT master (proven empirically):
  - **Data state IS consistent.** On push failure the editor fetches, `reset --hard
    origin/branch` (discards the local commit), re-syncs, and reports `save_failed`
    with job-sequence status `Error`. local HEAD == `origin/branch` == DB `commit_hash`;
    the edit is DISCARDED (not "honoured"). The specific corruption the issue describes
    (a kept-but-unpushed local commit that a later edit silently discards) does **not**
    reproduce — it was the behaviour of a much older version (the rollback `finally`
    has been in place since 2024-09-19, #9797; #13380 was filed 2025-11-19).
  - **Residual gap (real):** the user is not clearly told *what* happened. The editError
    page shows a generic "The file edit did not complete successfully. Please go back and
    try again." for ALL `save_failed` causes — it never says the push to GitHub failed or
    that the local change was discarded/reset to the remote version. The file editor's
    own code comment says: "We ignore that case in the UI." This is the source of the
    reporter's "confusion on if instructors should proceed."

## Root-cause hypothesis
Not a data-consistency bug on current master (that path is already handled). The
remaining defect is **observability/messaging**: a failed push is collapsed into the
generic `save_failed` outcome with no push-specific, predictable explanation, so the
instructor cannot tell a transient GitHub-push failure (retry later) from a content/
write error.

Ring-0 suspect files for trace injection:
- `apps/prairielearn/src/lib/editors.ts` (`Editor.executeWithServerJob`, push catch block, `classifyEditOutcome`)
- `apps/prairielearn/src/pages/editError/editError.html.ts` (failure message shown to the user)

## Empirical evidence (from `pushFailure.test.ts` / `pushExplore.test.ts`)
- Single edit, push rejected: `outcome=save_failed`, `seqStatus=Error`,
  local==remote==DB hash, `diskState=EDIT_DISCARDED`. (consistent)
- Two sequential edits (issue's literal scenario), #1 push fails then remote recovers:
  `edit1_was_honoured_locally=false` (rolled back), edit #2 succeeds cleanly to
  `EDIT_TWO` on local+remote. (consistent — no silent-discard-of-a-kept-commit)

## Decision
Design of keep-vs-discard is an open RFC (#1631, maintainer "not proposing as an
immediate change") and out of scope for a blind smallest-fix. The smallest-sufficient,
non-design-debate improvement that serves the issue's stated goal ("more deterministic
and predictable") is to make the **push-failure outcome explicit to the instructor**:
add a `pushFailed` signal and a clear, push-specific failure message (push to GitHub
failed; your change was not saved and the local copy was reset to the remote version;
retry when GitHub is reachable).
