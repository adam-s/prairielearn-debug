# Booting PL & Fast State Reset

How the harness runs a **real** PrairieLearn and resets it fast between iterations. The running stack is the backbone — it's what lets us inject logs and capture images. A boot that doesn't work is a **P0 harness bug to fix** (override the offending code/values in our space — never PL main), not a reason to downgrade to reading code. (Slice isolation is the fast *inner* loop; the booted stack is the *outer* loop for anything that needs the real system.)

## Boot the way PL boots (don't reinvent it)

PL's own `docker-compose.yml` + `scripts/init.sh` are the supported path and already do the right things — fighting them is what created our earlier "boot blockers." Verified facts:

- **Single container, `DEV=true`.** `init.sh` runs `make start-support`, then (because `DEV=true`) `make migrate-dev` + `make dev` — i.e. **runs from source via nodemon/tsx with hot-reload, migrations auto-applied.** No `dist/` step, no manual migrate.
- **External services switch by env.** `PGHOST` set ⇒ internal Postgres skipped; `REDIS_HOST` set ⇒ internal Redis skipped. **S3 has no clean skip** (s3rver derives its port from `PL_S3_ENDPOINT`, checks localhost) — keep S3 internal.
- **The build needs an override (solved).** PL's `Dockerfile` uses `COPY --parents` (the `1-labs` frontend) without a `# syntax=` directive, so plain `docker build` fails (`unknown flag: --parents`). `scripts/build-image.sh` prepends `# syntax=docker/dockerfile:1-labs` to a throwaway copy and builds with `buildx` — PL main untouched. **The general pattern: override offending code/values just-in-time; never mutate the source.**

## The model: build once → warm → reset

1. **Build once, at the commit under test.** `pl-debug:base` bakes `node_modules`+build from a PL checkout via `build-image.sh [tag] [context]`. The journey mounts the worktree's *source* over it, so **the image's baked deps must match the worktree commit's deps.** For current-issue debugging the worktree is off main ≈ the image, so one build serves every run. Rebuild when the Dockerfile or deps change — **including when the worktree is a commit whose deps diverge from the image** (a historical base): mounting that source over stale `node_modules` boots a PL that **crashes on a missing module** (`ERR_MODULE_NOT_FOUND` / `Cannot find package …`). That crash right after a mount *is* the signal. Fix is general and commit-agnostic: `build-image.sh pl-debug:base <worktree>` rebuilds deps from that worktree's own manifests. (Or `docker pull prairielearn/prairielearn` to skip building.) **This is now enforced automatically:** `build-image.sh` stamps the source commit (`pldebug.commit` image label) and `run-journey.sh` rebuilds whenever the warm image's commit ≠ the worktree's (and recreates a container left running on a stale image). The skew isn't only `node_modules` — PL also bakes its **workspace packages** (`packages/*/dist`, gitignored and **not** hot-reloaded; only `apps/*` source is mounted), so a stale image surfaces as a missing **package export** (`No matching export "X" … for import`) exactly as stale `node_modules` surfaces as a missing module. To debug code *inside* a `packages/*` lib (its `dist` isn't hot-reloaded), `run-journey.sh --package <name>` mounts that package's source and rebuilds its `dist` in-container (`pl-entrypoint.sh`) **before** the app boots — so the app runs the worktree's package code.
2. **Boot once, keep warm.** Bring the stack up and leave it up across iterations — don't `down`/`up` per run (a cold boot is minutes).
3. **Reset state fast — golden template DB.** After the first migrate+seed, snapshot a golden DB; reset per run by recreating the app DB from it (seconds, not minutes).

### Golden-template-DB reset (validated — see `scripts/db-reset.sh`)

Run PL on a **named** app DB, not the default `postgres` (you can't drop/template the maintenance DB). The harness names it `prairielearn_<journey>` via `CONDUCTOR_WORKSPACE_NAME`; `scripts/pl-entrypoint.sh` `createdb`s it before `init.sh` migrates.

**Validated gotcha: PL does NOT survive a connection kill.** Force-terminating its pool yields a FATAL `57P01` and **PL crashes** (`nodemon: app crashed — waiting for file changes`). So the reset kills the connections *on purpose*, swaps the DB, then **restarts the PL app** (touch a watched file → nodemon reloads) and waits for `/pl`. Measured ~**14s** per reset (the app restart dominates) — not seconds, but far faster than a cold rebuild.

```sql
-- snapshot (first call): block reconnects, kill conns, copy, re-open
ALTER DATABASE prairielearn_debug WITH ALLOW_CONNECTIONS false;
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='prairielearn_debug' AND pid<>pg_backend_pid();
CREATE DATABASE prairielearn_debug_golden TEMPLATE prairielearn_debug;
ALTER DATABASE prairielearn_debug WITH ALLOW_CONNECTIONS true;
-- reset (later calls): FORCE drop terminates conns + drops atomically (PG13+)
DROP DATABASE prairielearn_debug WITH (FORCE);
CREATE DATABASE prairielearn_debug TEMPLATE prairielearn_debug_golden;
```

Then `redis-cli FLUSHALL` and `touch …/src/server.ts` to restart PL. All driven by `scripts/db-reset.sh <journey>` via `docker exec` (internal Postgres).

## Validated by booting it (empirical, not assumed)

- **The baked image boots a real PL.** `docker run -e DEV=true pl-debug:base` → internal services + migrate-dev + `make dev`; `/pl` serves `[DEV] Home | PrairieLearn`, `/pl/dev_login` → 302 → logged in as **admin**.
- **Port collision is real.** A host process on `[::1]:<port>` (e.g. another project's dev server) shadows `localhost`, so you hit the wrong app and **a 200 lies.** Use a free, uncommon host port and curl `127.0.0.1` (IPv4), or publish to `127.0.0.1:<port>`. **Always verify the page `<title>`, never trust a bare 200.**
- **Persona = effective-user cookies.** PL reads `req.cookies.pl2_requested_uid` / `pl2_requested_course_role` / `pl2_requested_course_instance_role` (legacy `pl_*`). Log in via `/pl/dev_login` (dev admin), then set those cookies to view as student/instructor — *not* headers. (Full Playwright flow still to verify live.)
- **Run model: baked image + worktree source-subdir mounts (confirmed).** Mounting the worktree's `apps/prairielearn/{src,python,elements}` over `pl-debug:base` runs **our** code (a worktree-only marker fired) with nodemon hot-reload, and **does not shadow `node_modules`** (we mount source subdirs, not the whole `/PrairieLearn`). This is the run model: build the image once, mount the worktree's source over it, keep warm.
- **Inject-and-observe works end-to-end (confirmed).** A timestamped `console.error` added to a route handler hot-reloaded and fired in the running app's logs on the next request — precise-timestamp debug logging on real PL, the whole point. (It also revealed the home handler runs twice per request — observability paying off immediately.)
- **Python tests/slices run in-container via `uv run` (confirmed).** `pl-debug:base` ships `uv`; from `/PrairieLearn`, `uv run pytest <path>` (e.g. an element's `*_test.py`) and `uv run python` resolve the project venv — which provides `pytest` **and** the importable `prairielearn` package, so the project's Python suite runs in-image with no extra install. The first `uv run` syncs the venv (one-time), so do it in the **warm** container, not a throwaway `--rm`. (Bare `python3` won't see `prairielearn` — go through `uv run`, or use `slice-run.sh`, which sets `PYTHONPATH` for probe scripts.)

## Optimization menu

- **Build:** build-once + reuse; BuildKit layer cache; keep code out of the cached layers that matter.
- **Boot:** warm container (no down/up); skip external-grader/workspace support (don't mount the docker socket) unless the issue needs it; `tmpfs` for the Postgres data dir for fresh-each-run speed.
- **State:** golden template DB (primary); `docker commit` a seeded container to `pl-debug:seeded` to swap whole-filesystem snapshots; tar a named Postgres volume for portable snapshots; `git` in the worktree to reset code.

## Reset checklist (between iterations)

1. terminate PL conns → `DROP/CREATE DATABASE pl TEMPLATE pl_golden`
2. `redis-cli FLUSHALL`; clear s3rver data
3. worktree: `git checkout -- .` / `inject-trace.sh --revert` if needed
4. container stays **up** — only the state was reset

## Still open (resolve next, by booting — don't pre-guess)

- Whether to externalize Postgres or run template reset inside the warm container.
