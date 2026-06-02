# Booting PL & Fast State Reset

How the harness runs a **real** PrairieLearn and resets it fast between iterations. This is the backbone — the running stack is what lets us inject logs and capture images. A boot that doesn't work is a **P0 harness bug to fix**, never a reason to downgrade to reading code. (Slice isolation is the fast *inner* loop; the booted stack is the *outer* loop for anything that needs the real system.)

## Boot the way PL boots (don't reinvent it)

PL's own `docker-compose.yml` + `scripts/init.sh` are the supported path, and they already do the right things — fighting them is what created our earlier "boot blockers." Verified facts (PL source, not assumption):

- **Single container, `DEV=true`.** `init.sh` runs `make start-support` then, because `DEV=true`, `make migrate-dev` + `make dev-all` — i.e. **runs from source via nodemon/tsx with hot-reload, migrations applied automatically.** No `dist/` step, no manual migrate.
- **External services switch by env:** `PGHOST` set ⇒ `start-postgres.sh` skips the internal Postgres (uses ours); `REDIS_HOST` set ⇒ skips internal Redis. **S3 has no clean skip** (s3rver derives its port from `PL_S3_ENDPOINT` and only checks localhost) — so keep S3 *internal* to the container, and externalize only what we need to snapshot.
- **Dev login:** route `GET /pl/dev_login` logs in as the **config-set** `authUid`/`authName`/`authUin` (provider `dev`) — *not* request headers, *not* a uid param. Persona switching is therefore via config + PL's effective-user ("view as") mechanism, **to be confirmed empirically against the running instance** (`setPersona` must be rewritten to match what we observe, not headers).
- **The `node_modules` gotcha:** the Dockerfile bakes `node_modules` + build at `/PrairieLearn`. Bind-mounting a worktree over `/PrairieLearn` **shadows** them. Options, in order of robustness: (a) **bake the worktree code into the image** (no source mount; rebuild per code change is layer-cached/fast); (b) mount the worktree *and* a named volume for `node_modules` (monorepo makes this fiddly — nested `node_modules`); (c) `make deps` inside the worktree. Resolve which, empirically, at first boot.
- **The build needs an override (solved):** PL's `Dockerfile` uses `COPY --parents` (the `1-labs` frontend) but ships no `# syntax=` directive, so a plain `docker build` fails: `unknown flag: --parents`. We **override in our space** — `scripts/build-image.sh` prepends `# syntax=docker/dockerfile:1-labs` to a throwaway copy and builds it with `buildx`. PL main is never touched. This is the general pattern: **to get something running, write a script that overrides the offending code/values just-in-time — never mutate the source.**

## The model: build once → warm → reset

1. **Build once.** `pl-debug:base` from a PL checkout (deps+build baked). Rebuild **only** when the Dockerfile or deps change — never per journey. (Or `docker pull prairielearn/prairielearn` to skip building.)
2. **Boot once, keep warm.** Bring the stack up and leave it up across iterations. Code reaches the container by image rebuild (layer-cached) or hot-reload (if the mount/deps issue is solved). Don't `down`/`up` per run.
3. **Reset state fast — golden template DB (chosen mechanism).** After the first migrate+seed, snapshot a golden DB; reset per run by recreating from it. Seconds, not minutes.

### Golden-template-DB reset (the primary)
```
# once, after first boot + seed (exampleCourse, dev users):
CREATE DATABASE pl_golden TEMPLATE postgres;     -- or template from the seeded db
# per run/iteration reset (no client connected to the target):
DROP DATABASE pl;  CREATE DATABASE pl TEMPLATE pl_golden;   -- Postgres file-copies → ~seconds
```
Pair with `redis-cli FLUSHALL` and clearing the s3rver dir. Postgres must be reachable to `DROP/CREATE` (externalize Postgres, or run these via `docker compose exec` inside the warm container).

## Optimization menu (apply as needed)
- **Build:** build-once + reuse; BuildKit layer cache; code never in the cached layers that matter (bind-mount or top layer only).
- **Boot:** warm container (no down/up); skip external-grader/workspace support (don't mount the docker socket) unless the issue needs it; `tmpfs` for the Postgres data dir for fresh-each-run speed.
- **State:** golden template DB (primary); `docker commit` a seeded container to `pl-debug:seeded` to **swap whole-filesystem snapshots**; tar a named Postgres volume for portable snapshots; `git` in the worktree to reset code.
- **Swap:** code is the worktree → switch issue/branch by repointing the mount or `git checkout`; state by template reset.

## Reset checklist (between iterations/journeys)
1. `DROP/CREATE DATABASE pl TEMPLATE pl_golden` (or restore snapshot)
2. `redis-cli FLUSHALL`; clear s3rver data
3. worktree: `git checkout -- .` / `inject-trace.sh --revert` if needed
4. container stays **up** — only the state was reset

## Status / open empirical questions (resolve at first boot, don't pre-guess)
- Which `node_modules` strategy actually works for serving the worktree's code (bake vs volume vs in-container deps).
- The exact persona-switch flow (`/pl/dev_login` + effective user) → drives the `setPersona` rewrite.
- Whether to externalize Postgres (for snapshot/reset convenience) or run template-DB reset inside the warm container.
