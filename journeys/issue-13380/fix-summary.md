# Fix summary — issue #13380: Improve reliability when git push fails

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/13380 (OPEN, no PR)

## Problem (plain language)
When an instructor edits course content through the UI, PrairieLearn commits the
change locally and pushes it to the course's git remote. If that `git push` fails
(GitHub outage, rejected push, network error), instructors were left confused about
whether their change had been saved and whether they should keep editing.

## Root cause (what's actually true on current master)
Two distinct things, separated by reproducing empirically:

1. **The data-consistency aspect is already handled on current master.** On a push
   failure the editor fetches, `reset --hard origin/<branch>` (discarding the local
   commit), re-syncs, and reports the edit as failed. After the failure the local
   repo HEAD, the DB `commit_hash`, and `origin/<branch>` all agree and the edit is
   discarded. The specific corruption the issue describes — a kept-but-unpushed local
   commit that a *later* edit silently discards — does **not** reproduce; that was the
   behaviour of a much older version (the rollback has been in place since 2024-09-19,
   PR #9797; the issue was filed 2025-11-19).

2. **The residual, real defect is observability.** A failed push was collapsed into
   the generic `save_failed` outcome, so the instructor only saw *"The file edit did
   not complete successfully. Please go back and try again."* — indistinguishable from
   a write/validation error, with no hint that GitHub was the problem or that their
   change had been reset to the remote version. The file editor code literally said
   *"We ignore that case in the UI."* This is the source of the reporter's confusion.

## What changed and why
Smallest-sufficient, non-design-debate fix that makes the push-failure outcome
**deterministic and clearly communicated** (the issue's stated goal), without taking a
side in the keep-vs-discard RFC (#1631):

- `apps/prairielearn/src/lib/editors.ts`
  - `Editor.executeWithServerJob`: set `job.data.pushFailed = true` in the push
    `catch`; clear it (`= false`) if the retry push succeeds.
  - `EditOutcome`: add `'push_failed'`.
  - `classifyEditOutcome`: when nothing was saved, return `push_failed` if
    `pushFailed`, else the existing `save_failed`.
- `apps/prairielearn/src/pages/editError/editError.html.ts`: a push-specific message
  (push to GitHub failed; your change was not saved and the local copy was reset to
  the version on GitHub; no changes were lost on GitHub; retry once GitHub is
  reachable).
- `apps/prairielearn/src/pages/instructorFileEditor/instructorFileEditor.html.ts`:
  `getSyncAlert` gets a `push_failed` banner (the exhaustive switch requires it).
- `apps/prairielearn/src/pages/instructorFileEditor/instructorFileEditor.ts`:
  `push_failed` now counts as "not saved" (was only `save_failed`); stale comment
  updated.

No SQL/query changes → no query-performance audit needed.

## Evidence
- **Regression test** `apps/prairielearn/src/tests/pushFailure.test.ts` — drives a real
  `FileModifyEditor` edit against a remote with a push-rejecting `pre-receive` hook.
  - On **base**: `outcome=save_failed`, `pushFailed=undefined` → RED.
  - With **fix**: `outcome=push_failed`, state consistent (local==remote==DB) → GREEN.
- **Render test** `apps/prairielearn/src/tests/pushFailureRender.test.ts` — renders the
  real `EditError` component for `save_failed` vs `push_failed`; asserts the generic vs
  push-specific message.
- **Before/after screenshots** (real `EditError` render):
  - `/tmp/prairielearn-debug/issue-13380/screenshots/edit-error-01-BEFORE-save_failed.png`
  - `/tmp/prairielearn-debug/issue-13380/screenshots/edit-error-02-AFTER-push_failed.png`
- **Red-team siblings** (all hold): successful push → `success` (pushFailed unset);
  pre-push write failure → stays `save_failed`; two sequential edits (#1 push fails,
  remote recovers) → #1 `push_failed`, #2 clean `success`; timeout-during-success →
  retry `success`.
- **Neighbors green**: courseEditor (140), fileEditor (1318), editorUtil (24),
  assessmentSetRenameEditor (1), questionDeleteRewrite (2); `tsgo` typecheck 0 errors.

## Double-up
No open upstream PR for #13380 (verified via GraphQL timeline + PR search). Not a
double-up.
