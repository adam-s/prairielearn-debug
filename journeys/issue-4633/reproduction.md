# issue-4633: Deleting files in web UI does not delete empty directories

Source: https://github.com/PrairieLearn/PrairieLearn/issues/4633

## Problem
Deleting a file in the web UI was reported (2021) to leave the now-empty directory on
disk — untracked by git, unremovable from the UI.

## Outcome: ALREADY RESOLVED on current upstream master (`e21c3f143`)
The reported symptom does not reproduce. Deleting the last file in a directory now
removes the now-empty preceding directories. → already-resolved path: fork
close-suggestion issue with empirical proof, no fix PR.

## Mechanism (where it's resolved)
Editors no longer rely on each editor pruning its own dirs. The base `Editor` runs a
clean+reset after every edit:
- `apps/prairielearn/src/lib/editors.ts:140` — `cleanAndResetRepository` → `git clean -fdx`
  (removes untracked directories, including the empty one a delete leaves behind) + `git reset --hard`.
- Called post-commit at `editors.ts:339` (`cleanAndResetRepository(course, 'HEAD', …)`) and in the
  failure `finally` (~402) with the comment *"remove any empty directories that might have been left
  behind by operations like renames."*
- An edit requires a git remote (safety check `editors.ts:275-278` fails early otherwise), so this
  cleanup runs for every successful file delete.
- Introduced/solidified in #9797 (`fe89432c8`, 2024-09) atop the file-editor refactor #8680
  (`37ec9d87c`, 2024-03). The 2021 report pointed at the old `lib/editors.js`, before this rewrite.

## Proof (empirical, in the warm container)
Extended `apps/prairielearn/src/tests/fileEditor.test.ts`: after deleting the last file in a
directory, assert the now-empty dir is gone on disk (`courseLiveDir`) — across course / course
instance / assessment / question × Files / Client / Server / Test (13 cases).
- Current master: **1331 passed (1331)**.
- With `git clean -fdx` disabled (to isolate the mechanism): exactly those **13** assertions fail
  (`expected true to be false` — the #4633 symptom), the other 1318 pass.
- Restored: **1331 passed** again.

Run: `./scripts/run-pl-tests.sh --issue 4633 apps/prairielearn/src/tests/fileEditor.test.ts`
