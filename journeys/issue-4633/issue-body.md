# Appears resolved: deleting a file in the web UI now removes empty directories

**Upstream issue:** [`PrairieLearn/PrairieLearn#4633`](https://github.com/PrairieLearn/PrairieLearn/issues/4633) (open since 2021)

[`PrairieLearn/PrairieLearn#4633`](https://github.com/PrairieLearn/PrairieLearn/issues/4633) reports that deleting a file in the web UI leaves the now-empty directory on disk — untracked by git, and unremovable from the UI. **On current upstream master (`e21c3f143`) this no longer reproduces:** deleting the last file in a directory removes the now-empty preceding directories.

This is a close-suggestion with reproducible proof, filed on a fork. No upstream action has been taken.

## Why it's resolved — the mechanism

Editors no longer rely on each editor pruning its own directories. After **every** edit, the base `Editor` runs a clean + reset of the course working tree:

```ts
// apps/prairielearn/src/lib/editors.ts
async function cleanAndResetRepository(course, revision, env, job) {
  job.info('Clean local files not in remote git repository');
  await job.exec('git', ['clean', '-fdx'], { cwd: course.path, env }); // removes untracked dirs, incl. empty ones
  job.info('Reset state to remote git repository');
  await job.exec('git', ['reset', '--hard', revision], { cwd: course.path, env });
}
```

It runs right after the edit is written and committed:

```ts
await writeAndCommitChanges();
await cleanAndResetRepository(this.course, 'HEAD', gitEnv, job); // <- prunes the empty dir a delete leaves behind
```

and again in a `finally`, whose comment names this exact behavior:

> Clean up to remove any empty directories that might have been left behind by operations like renames.

`git clean -fdx` removes untracked directories, and an empty directory left by a delete is untracked (git doesn't track empty directories). An edit also requires a git remote (the editor fails early otherwise), so this cleanup runs for every successful file delete.

Introduced/solidified in #9797 (`fe89432c8`, 2024-09), on top of the file-editor refactor #8680 (`37ec9d87c`, 2024-03). The 2021 report pointed at the old `lib/editors.js`, before this rewrite.

## Proof (empirical)

I extended the existing file-editor test suite so that, after deleting the last file in a directory, it asserts the now-empty directory no longer exists on disk (`courseLiveDir`). It covers course, course instance, assessment, and question scopes × Files / Client / Server / Test areas — 13 delete cases.

| Run | Result |
|---|---|
| Current master (`e21c3f143`) | **1331 passed (1331)** — every empty directory is removed |
| With the post-edit `git clean -fdx` disabled | exactly **13** assertions fail (`expected true to be false` — the empty dir lingers, i.e. the #4633 symptom); the other 1318 still pass |

Toggling that one line is what flips the 13 cases red ⇄ green, which both confirms the test is meaningful and isolates `git clean -fdx` as the resolving mechanism.

The check added to `apps/prairielearn/src/tests/fileEditor.test.ts`:

```ts
function testDeleteFile(params: { url: string; path: string; removedDir?: string }) {
  // … existing GET + POST delete_file …

  // Deleting the last file in a directory should also remove the now-empty preceding directories.
  if (params.removedDir) {
    describe(`delete_file should remove the now-empty ${params.removedDir}`, function () {
      it('should not exist on disk', async () => {
        assert.isFalse(await fs.pathExists(path.join(courseRepo.courseLiveDir, params.removedDir!)));
      });
    });
  }

  pullAndVerifyFileNotInDev(params.path);
}
```

(plus `removedDir: path.join(<area>, 'subdir')` on the four subdir-delete call sites, which already upload a file into `subdir` and then delete it).

## Suggested action

- Close [`PrairieLearn/PrairieLearn#4633`](https://github.com/PrairieLearn/PrairieLearn/issues/4633) as resolved.
- Optional: I can open a PR adding the regression test above, to lock in the behavior so it can't silently regress.

---
*Filed on a fork as a close-suggestion with reproducible proof. Investigated with Claude Code via a PrairieLearn debug harness; reviewed by @adam-s.*
