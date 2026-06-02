---
description: What lives where — harness repo vs worktree vs main PL checkout
---

# Worktree Boundaries — three spaces, one mutable

All issue work is isolated so the harness repo and the PrairieLearn main checkout stay clean.

| Space | Path | Mutable? | Purpose |
|---|---|---|---|
| **Harness repo** | this repo | NO (during a journey) | scripts, skills, hooks, packages, docker-compose |
| **PL main** | `$PL_MAIN` (default `/Users/adamsohn/Projects/Temp/PrairieLearn`) | **NEVER** | the pristine source the worktrees branch from |
| **Worktree** | `/tmp/prairielearn-debug-worktrees/<id>/prairielearn/` | YES — **anything** | all issue-specific code edits + trace injection |

## Total license inside the worktree

"Mutable" means *fully* mutable. Inside the worktree you may change **any code, in any way necessary**, to get the app running and the bug reproduced/fixed: rewrite PL source, patch the `Dockerfile`, pin or add dependencies, edit migrations, change config, add a shim, stub a flaky external call, or temporarily disable a check that blocks boot. The worktree is disposable — it's deleted at cleanup and the trace injection is reverted first — so don't be conservative. If the app won't start or won't reproduce, editing PL's own code is the *expected* move. The only hard limit is the boundary: those edits live in the worktree, never in `$PL_MAIN`.

## Enforced, not just documented

`.claude/hooks/guard-worktree-writes.sh` (PreToolUse on Write|Edit) **hard-denies** any edit under `$PL_MAIN`. You physically cannot corrupt the pristine checkout from a journey. Worktrees branch off it via `git -C "$PL_MAIN" worktree add`, so if main were dirty every future journey would inherit the mess.

## Where things go

- **Edit PL code / inject traces** → the worktree, always.
- **Write `scenario.ts` / `setup.sh`** → the journey dir (`journeys/<id>/`), mounted read-only into the container.
- **Artifacts** (screenshots, logs, trace, DB dumps) → `/tmp/prairielearn-debug/<id>/`.
- **Edit harness scripts/skills/packages** → only when fixing the *harness itself*, never mid-journey. These are shared; a change affects every future journey.

## Cleanup leaves main pristine

`./scripts/cleanup.sh --issue N` runs `git -C "$PL_MAIN" worktree remove` + `prune`, so PL's worktree list stays consistent. The branch remains in PL's git history (return to it later if needed). Run `inject-trace.sh --revert` first if you're keeping the branch — otherwise the injected trace lines ride along in the diff.

## No mixing

The worktree is a disposable sandbox for one fix, not a dev environment. The harness orchestrates PL; it is not a PL checkout and never holds PL commits. One journey, one issue, one branch.
