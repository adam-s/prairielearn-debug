# PrairieLearn Control Surfaces — Playwright Journeys & Debug Logging

How to take full control of the PrairieLearn codebase from the harness. PL is a **multi-process, multi-language monorepo**: a Node/Express web app that shells out to **Python** for question grading/rendering, plus separate **grader-host** and **workspace-host** services, Postgres, Redis, and S3. To debug it you need to observe and drive *every* layer and stitch the events into one timeline.

This doc is the map: where the seams are, what to inject, and how to drive each surface with Playwright.

All file paths below are relative to the PL worktree: `/tmp/prairielearn-debug-worktrees/issue-N/prairielearn/`.

---

## The Shape of the System (why control is hard)

```
Browser ──HTTP──▶ Express (apps/prairielearn, :3000) ──┬─▶ Postgres (:5432)
   ▲                      │                             ├─▶ Redis (:6379)
   │                      │                             └─▶ S3 (:9000)
   └──socket.io───────────┘
                          │
                          ├─ code-caller ──stdin/FD3──▶ Python zygote (subprocess)
                          │                              apps/prairielearn/python/zygote.py
                          │
                          ├─ grader-host (apps/grader-host) ─▶ Docker grading containers
                          └─ workspace-host (apps/workspace-host) ─▶ workspace containers
```

A single "submit answer" click crosses **all** of these. The bug is often *between* layers (a race, a serialization mismatch, a swallowed Python exception). One unified, timestamped log is the only way to see it.

---

## Part A — Debug Logging Injection (the timestamped spine)

Goal: **every layer writes one line per significant event, prefixed with an ISO-8601 millisecond timestamp and a correlation ID, all converging on one tailable file** so `sort` produces a true cross-process timeline. Pattern borrowed from `waypoint/plugin3/packages/debug` (single dated file, ISO timestamp as first token).

Target log: `/tmp/prairielearn-debug/issue-N/logs/trace-YYYY-MM-DD.log`

### A1. TypeScript / Node — the Winston seam (primary)
`packages/logger/src/index.ts` exports a single Winston `logger` (Console only) plus `addFileLogging({ filename, level })`, which adds a **File transport with `format.timestamp()` + `format.json()`** already wired. This is the cleanest injection point — every `logger.info/verbose/error` call in the app (hundreds of them) flows through it.

- **Inject:** call `addFileLogging({ filename: '/workspace/artifacts/logs/trace.log', level: 'debug' })` at server boot (`apps/prairielearn/src/server.ts`, early). No app code changes — you light up all existing logging at once.
- **Bump verbosity:** the Console transport is `level: 'info'`; the file transport can be `debug`/`verbose` to capture far more without touching call sites.

### A2. TypeScript — the `debug` npm module
Hot paths already use `import debugfn from 'debug'` (e.g. `code-caller-native.ts`, `assessment.ts`). Enable with env `DEBUG=prairielearn:*` on the app container. Zero code change, surfaces the internal state-machine transitions of the code-caller.

### A3. SQL — the Postgres pool seam
`packages/postgres/src/pool.ts` → `PostgresPool.queryAsync()` is the choke point every query passes through (`queryRow`, `queryRows`, `execute`, etc. all call it). Wrap it to log `{ sql_id, duration_ms, rowCount }` with a timestamp. This is also where to port waypoint's **QueryTracker** (N+1 detection, slow-query flagging) — same "patch the one prepare/query function" idea.

### A4. Python — the zygote seam (the hardest to see)
`apps/prairielearn/python/zygote.py` `worker_loop()` reads a JSON command per line from **stdin** and writes results to **file descriptor 3** (`open(3, "w")`); **stderr is captured by Node** and returned as the call's `output`. Python exceptions frequently get swallowed into that `output` blob and never surface.

- **Inject:** add timestamped lines to **stderr** around the dispatch — `sys.stderr.write(f"[{datetime.utcnow().isoformat()}Z] zygote call file={file} fcn={fcn}\n")` before the call, and elapsed-ms after. Stderr is already plumbed back to Node, so these land in the app log automatically.
- **Element-level:** `question_phases` / element code is invoked inside the loop; wrap the per-element call to time `generate`/`render`/`grade`/`parse` phases.

### A5. Code-caller boundary (TS ⇄ Python correlation)
`apps/prairielearn/src/lib/code-caller/code-caller-native.ts` is the Node side that spawns the zygote and does stdin→FD3 round-trips (state machine: CREATED→WAITING→IN_CALL→…). Log the JSON **in** and **out** with a generated `call_id`, and pass that `call_id` into the stdin payload so the Python-side log (A4) can print it too. That single shared ID is what lets you line up "Node sent X at T1" with "Python ran X at T2, returned at T3." **`inject-trace.sh --seam` wires exactly this, automatically and reversibly:** a server middleware binds one corr id per request, the code-caller stamps it into every Python call payload, and the zygote reads it back — so `code-caller-native:call sent` and `zygote:call recv` share the corr in one merged timeline. (Validated on the warm stack; the slowest-gap even surfaces the zygote's ~10s cold-import stall.)
`code-caller-container.ts` is the same contract but Python runs in a Docker container (production-like isolation) — instrument identically.

### A6. HTTP request envelope
`apps/prairielearn/src/lib/canonical-logger.js` is Express middleware logging request/response. Add a per-request `request_id` (e.g. `res.locals` UUID) and thread it down into A3/A5 so DB queries and Python calls are attributable to the originating click.

### A7. Cross-process services
- **grader-host** (`apps/grader-host/src/index.ts`) and **workspace-host** (`apps/workspace-host/src/interface.ts`) are separate Node processes with their **own** `@prairielearn/logger` instance — call `addFileLogging` in each, pointing at the **same** trace file (Winston File transport appends; multiple writers are fine for line-buffered appends).
- These run as their own docker-compose services; mount the shared `/workspace/artifacts/logs` into each.

### A8. Convergence & correlation summary
| Layer | File | Mechanism | ID to carry |
|---|---|---|---|
| HTTP | `canonical-logger.js` | middleware | `request_id` |
| App logs | `packages/logger` | `addFileLogging` | inherits `request_id` |
| SQL | `packages/postgres/pool.ts` | wrap `queryAsync` | `request_id` |
| TS→Py | `code-caller-native.ts` | log JSON in/out | `call_id` |
| Python | `python/zygote.py` | stderr writes | `call_id` |
| Graders/Workspaces | `grader-host`, `workspace-host` | `addFileLogging` | `job_id` |

Tail everything live: `tail -F /tmp/prairielearn-debug/issue-N/logs/trace*.log | sort` (or post-process sort by leading timestamp).

---

## Part B — Playwright Journey Surfaces

PL already ships Playwright: `apps/prairielearn/playwright.config.ts`, e2e tests in `apps/prairielearn/src/tests/e2e/` with `global-setup.ts` (template DB) and `fixtures.ts` (auth). Reuse its fixtures rather than reinventing auth.

### B1. Dev-mode auth (no SSO)
In `NODE_ENV=development`, PL exposes dev login — set the user via the dev-login form/header to impersonate **instructor vs. student vs. admin** without real auth. Persona switching is the backbone of journeys (most bugs are role-specific). Mirror waypoint's per-persona snapshot matrix.

### B2. The page surfaces worth driving
| Surface | Route shape | What it exercises |
|---|---|---|
| Student assessment | `/pl/course_instance/:id/assessment/:id` | variant generation, submission, grading (→ Python) |
| Instructor question editor | `/pl/course_instance/:id/instructor/question/:id` | render phase, live preview (→ Python) |
| Workspace question | question with `workspace` | workspace-host, container spawn, VS Code/Jupyter iframe |
| External grader question | autograded code | grader-host, Docker grading container |
| Course sync / git | instructor course settings | sync from disk/git, JSON validation |
| Gradebook / downloads | instructor gradebook | bulk DB queries (N+1 territory) |

### B3. Journey patterns (from waypoint)
- **Cold vs. warm walk:** first run *discovers* friction/breakage (exit 0, log it), re-run after fix *verifies*. `MODE=cold|warm`.
- **Render-gate:** before screenshotting, detect a broken page (error overlay, 500, empty root) and mark `rendered:false` instead of capturing a blank — otherwise broken states look "fine."
- **Persona × route matrix:** capture each key route as student/instructor/admin; diffs reveal access-control and rendering bugs.
- **Step screenshots:** numbered (`01-…`, `02-…`) into the artifacts dir; before/after tells the bug story.

### B4. WebSocket / realtime surfaces
PL uses **socket.io** heavily — instrument and drive these, they hide timing bugs:
- `apps/prairielearn/src/lib/socket-server.ts` — the io server
- `apps/prairielearn/src/lib/workspace.ts` — workspace state events
- `apps/prairielearn/src/lib/serverJobProgressSocket.ts` — long-job progress (course sync, grading)
- `apps/prairielearn/src/lib/externalImageCaptureSocket.ts` — image capture
Playwright can wait on socket-driven DOM updates; **don't use `networkidle`** (the socket keeps the connection open and it never fires) — wait on `domcontentloaded` + an explicit settle or a DOM assertion. Log socket emit/receive with timestamps (A1) to catch dropped/duplicated events.

### B5. Direct API / non-browser probes
Some bugs are pure backend — hit routes with `request` context (Playwright's APIRequest) to compare "browser sees 200" vs "direct HTTP 401/500," the access-gap pattern from intercept2. Useful for auth/CSRF/serialization bugs without UI noise.

---

## Part C — State Inspection & Reset

- **DB snapshots:** `pg_dump` before/after a journey → `db-before.sql` / `db-after.sql`; the diff *is* the evidence (which rows changed, in what order).
- **Idempotent reset:** reset to seed state before each run so journeys don't accumulate cruft (waypoint pattern). PL's `global-setup.ts` builds a template DB you can clone per run.
- **Migrations:** `apps/prairielearn/src/migrations/` (593 SQL files); a bug may be a missing/half-applied migration — assert schema state in setup.
- **Redis / S3:** flush between runs; stale workspace/chunk state in S3 (`andrewgaul/s3rver`) causes false repros.

---

## Part D — Process Control (Docker)

PL's own `docker-compose.yml` runs a single `pl` service mounting source, with Postgres/Redis/S3 started via `make start-support`. The harness instead runs each as its own compose service (Postgres pgvector, Redis, s3rver, app) so we control them independently and mount the **worktree** as the code volume — letting us edit code and restart just the app. App port is **3000** inside PL (harness maps to 3001). `make dev` gives nodemon hot-reload; for injected logging changes a container restart is the reliable path.

---

## Quick Decision Guide

- **"Where did this request go wrong?"** → enable A1+A6, add `request_id`, tail the sorted trace.
- **"Is the bug in Python grading?"** → A4+A5 with shared `call_id`; watch stderr in the app log.
- **"Slow page / too many queries?"** → A3 + QueryTracker port.
- **"Role-specific UI bug?"** → B1+B3 persona matrix with render-gate.
- **"Realtime/workspace flakiness?"** → B4, log socket events, avoid `networkidle`.
- **"State corruption?"** → Part C before/after `pg_dump` diff.
