# Description

**What this fixes:** When an instructor's edit fails because the `git push` to the course's remote failed, PrairieLearn now tells them so specifically — that the push to GitHub failed, that their change was not saved, and that the local copy was reset to the version on GitHub — instead of a generic "the file edit did not complete successfully".

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13380/evidence-assets/edit-error-01-BEFORE-save_failed.png) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-13380/evidence-assets/edit-error-02-AFTER-push_failed.png) |
| *Failed push shows the generic edit-failure message — no mention of GitHub or that the change was discarded.* | *Failed push shows a push-specific, actionable message: not saved, local reset to GitHub's version, retry when reachable.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#13380`](https://github.com/PrairieLearn/PrairieLearn/issues/13380)
closes #69

**Scope note (what's already handled on `master`):** I reproduced the issue empirically first. The **data-consistency** half is already solid on current `master`: on a push failure the editor fetches, `reset --hard origin/<branch>` (discarding the local commit), re-syncs, and reports failure — afterwards the local repo HEAD, the DB `commit_hash`, and `origin/<branch>` all agree and the edit is discarded. The specific corruption in the report (a kept-but-unpushed local commit that a *later* edit silently discards) no longer reproduces; that rollback has been in place since #9797 (2024-09). What remains is purely **observability**, which this PR addresses. The larger background-sync redesign (#1631) is intentionally out of scope.

**Root cause:** A failed push is collapsed into the generic `save_failed` outcome. `classifyEditOutcome` (`apps/prairielearn/src/lib/editors.ts`) only distinguished "nothing saved" from "synced", so `editError.html.ts` had no way to show a push-specific message, and `instructorFileEditor.ts` literally commented *"We ignore that case in the UI."*

**The change (before → after):**

```ts
// editors.ts — classifyEditOutcome
// before:
if (!data.saveSucceeded) return 'save_failed';
// after: a push that failed (vs a write / pre-push error) is its own outcome
if (!data.saveSucceeded) return data.pushFailed ? 'push_failed' : 'save_failed';

// editors.ts — Editor.executeWithServerJob, push catch / retry
} catch {
  job.data.pushFailed = true;            // <-- new: the push, not the write, failed
  ...
  try { await job.exec('git', ['push'], ...); job.data.pushFailed = false; /* retry won */
        job.data.saveSucceeded = true; } finally { /* clean+reset */ }
}
```

`editError.html.ts` and `instructorFileEditor.html.ts` render a push-specific message for the new `push_failed` outcome.

**Why this is correct:**
- `pushFailed` is set **only** in the push `catch` and cleared the instant the retry push succeeds, so it is true iff the edit ultimately failed *at the push step* — pre-push failures (write, sharing check) keep the generic `save_failed`, and a successful (or retry-successful) push reports `success`.
- It changes **only the message** shown for an already-failing edit; the existing rollback/sync/consistency behaviour is untouched, so the state guarantees `master` already provides still hold.

**Regression check (blast radius):**
- **Changed symbol(s):** `EditOutcome` (added `'push_failed'`) and `classifyEditOutcome`. I traced every consumer:
  - `editError.html.ts` — added a `push_failed` branch (the page a failed entity edit redirects to).
  - `instructorFileEditor.html.ts` `getSyncAlert` — added a `push_failed` case; this is an **exhaustive** `switch` with `assertNever`, so the new variant is type-checked (`tsgo`: 0 errors).
  - `instructorFileEditor.ts` — `push_failed` now counts as "not saved" (was `!== 'save_failed'` only), so the unsaved-draft alert still fires on a push failure.
- **Unchanged behavior:** successful push → `success`; pre-push write failure → `save_failed`; sync failure → `sync_failed`; JSON errors → `sync_json_errors`. Covered by `courseEditor.test.ts` (140), `fileEditor.test.ts` (1318), `editorUtil.test.ts` (24), `assessmentSetRenameEditor.test.ts`, `questionDeleteRewrite.test.ts` — all green.
- **Not touched:** the git fetch/reset/sync flow and `course.commit_hash` handling — the consistency behaviour is already correct and unchanged. No SQL/query changes → no query-plan impact.
- **Red-team (siblings in the same class):** successful push → `success` (`pushFailed` never set); pre-push write failure → stays `save_failed`; two sequential edits with #1's push failing then the remote recovering → #1 `push_failed`, #2 clean `success`; push that times out client-side but the retry succeeds → `success`. None re-create the failure or mis-flag the happy path.

**Alternatives considered:**
- *Keep the local commit when the push fails (don't reset)* — this is the keep-vs-discard design question raised in #1631; it's a larger behavioural change the maintainers have said they don't want as an immediate step, so this PR deliberately keeps the current discard behaviour and only makes it legible.
- *Surface the raw git error text* — already available under "Show detail"; a plain-language, push-specific summary is clearer for instructors.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** drive a `FileModifyEditor` edit against a course whose remote rejects pushes (a `pre-receive` hook that exits 1). On `master` the job ends `save_failed` with `job.data.pushFailed` unset, and the edit-error page shows the generic message.

**Regression test added:** `apps/prairielearn/src/tests/pushFailure.test.ts` — fails on the base branch (`outcome=save_failed`, `pushFailed=undefined`), passes with this change (`outcome=push_failed`), and asserts the failed-push end-state is self-consistent (local HEAD == `origin/<branch>` == DB `commit_hash`, edit discarded). `apps/prairielearn/src/tests/pushFailureRender.test.ts` renders the real `EditError` component and asserts the generic vs push-specific message.
Run them: `pnpm test apps/prairielearn/src/tests/pushFailure.test.ts apps/prairielearn/src/tests/pushFailureRender.test.ts`

**Neighbors:** existing editor/file-editor tests still pass (see blast radius above).

**Manual verification:** the before/after screenshots above are the real `EditError` page rendered for the two outcomes.
