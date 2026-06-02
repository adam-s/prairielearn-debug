# PrairieLearn Architecture Patterns

The mental model of how PL's spread-out code flows, so you know **what a piece of code does and where behavior lives** before you inject a trace into it. Companion to [control-surfaces.md](./control-surfaces.md) (which is *where to inject*); this is *what you're looking at*.

Referenced by symbol and directory names (stable), never line numbers (they rot). Paths are relative to the PL worktree. Each pattern ends with **seams** — where bugs hide.

---

## 1. Request lifecycle

**Model:** an Express middleware chain progressively enriches `res.locals`; page handlers render from it.

- Assembled in `server.ts` (`initExpress`). ~40 middleware in `middlewares/`: instrumentation → session (`@prairielearn/session`) → `setLocalsFromConfig` → **authn** (`authn.ts`, API: `authnToken.ts`) sets `res.locals.authn_user` → features + CSRF (`csrfToken.ts`) → **authz** (`authzCourseOrInstance.ts`, `authzHasCourseInstanceAccess.ts`) sets `res.locals.authz_data`.
- Pages are routers in `pages/<name>/<name>.ts`. Terminal error handler: `pages/error/error.ts`. Effective vs real user: `res.locals.user` (may differ from `authn_user` under impersonation).
- **Seams:** middleware *order* is load-bearing (authn before authz; CSRF after body parse; file uploads must run `multer` before the body parser or CSRF fails). A page assuming an unset `res.locals.*` field crashes — no static guarantee it was populated.

## 2. Question & element lifecycle

**Model:** a question variant moves through fixed phases, each a Python function with a defined data contract. Elements (`<pl-*>`) plug into those phases.

- Phases (`question-servers/types.ts`, `freeform.ts`): **generate → prepare → render → parse → grade** (+ **test** for element self-tests). Data dict carries `params`, `true_answer`, `options`, `submitted_answer`, `format_errors`, `partial_scores`, `feedback`.
- Variant creation: `question-variant.ts` (`ensureVariant` → `makeVariant` → module `generate`). v3 **freeform** (`question-servers/freeform.ts`, question `server.py`) vs legacy v2 **calculation** (`calculation-worker.ts`).
- Elements: core in `apps/prairielearn/src/elements/<name>/`, course elements in `<course>/elements/`. Each has `info.json` (controller + dependencies), `<name>.py` (`render`/`prepare`/`grade`/`parse`), `<name>.mustache`, optional `clientFilesElement/` JS.
- **Seams:** worker reuse means Python side-effects/global state leak to the next call; a missing element is only caught at render, not sync; non-serializable `true_answer` fails silently across the boundary.

## 3. Code-caller / Python boundary

**Model:** Node calls a pooled Python **zygote** subprocess over stdin (call) / **FD3** (result), both newline-delimited JSON.

- `lib/code-caller/index.ts` (`withCodeCaller` — checkout from `generic-pool`), `code-caller-native.ts` (subprocess) / `code-caller-container.ts` (Docker). Python side: `python/zygote.py` reads stdin, imports `<cwd>/<file>.py`, calls `fcn(*args)`, writes result to FD3.
- Call types set `cwd`/paths: `question`, `course-element`, `core-element`, `v2-question`, plus `ping`/`restart`. State machine: CREATED→WAITING→IN_CALL→WAITING (restart confirmed via FD4).
- **Seams (the hardest to see):** Python exceptions are caught and serialized into the call's `output` — they surface as data, not throws, and get swallowed; a missing FD3 newline hangs Node until timeout; wrong `cwd` makes `import` fail silently; global-state mutation persists across pooled calls. **This is the #1 place to carry a shared `call_id` and trace both sides.**

## 4. Sync (disk → DB)

**Model:** read course files → validate against Zod schemas → upsert in a transaction; errors are *collected*, not thrown.

- `sync/syncFromDisk.ts` orchestrates; per-entity modules in `sync/fromDisk/*` (course info, topics, tags, questions, assessments, course instances). `sync/course-db.ts` is the loaded structure; `sync/infofile.ts` validates; schemas in `schemas/`.
- Matches rows by `uuid` then string `id`; soft-deletes via `deleted_at`; records `audit_logs`; flushes element caches at the end. Validation errors carry `filename`/`line_number`, shown on the syncs page.
- **Seams:** a named lock serializes concurrent syncs (a crashed sync blocks the next until lock timeout); unknown `info.json` fields are silently ignored; cache flush is end-of-sync, so a page hit mid-sync sees stale elements.

## 5. Assessment & grading flow

**Model:** assessment_instance → instance_question → variant → submission; grading is async via internal or external graders.

- Entry: `question-submission.ts` (`saveSubmissionFromForm`). Internal grader (`grading.ts`) runs the `grade` phase immediately; external (`externalGrader.ts`) enqueues a `grading_job` (SQS/local) and returns via `externalGraderResults.ts`; manual (`manualGrading.ts`) waits for an instructor. Scores roll up on fetch (not cached). Socket broadcast updates the page.
- Key models: `assessment.ts`, `assessment-instance.ts`, `instance-question.ts`. Manual grading keeps `auto_points`/`manual_points` separate and merges rubric panels.
- **Seams:** changing a variant should clear `grading_job_id` or a stale score lingers; internal/external completion races can overwrite; score rollup on fetch is N+1-prone under load.

## 6. Rendering pipeline

**Model:** traverse question HTML → render each `<pl-*>` element (Python) → apply Mustache → wrap in the React question panel.

- `question-servers/freeform.ts` traverses and renders; `question-render.ts` (`getAndRenderVariant`) wraps via `components/QuestionContainer.tsx` / `SubmissionPanel.tsx`. Element `.mustache` templates receive `options` (client-file URLs, scripts). Large questions chunk via `lib/chunks.ts`. HTML escaping/traversal lives in the internal Python traverse + `@prairielearn/html`.
- **Seams:** entity escaping in the traverse step (escape vs unescape — double-processing corrupts entities); missing/circular element references hang or crash render; Mustache-active syntax inside `params` is interpreted; element JS load order is dependency-sensitive.

## 7. Data layer

**Model:** no ORM. Each `models/<x>.ts` pairs with `models/<x>.sql` of named blocks (`-- BLOCK name`), loaded via `loadSqlEquiv(import.meta.url)`, called through `@prairielearn/postgres` and validated by a Zod row schema from `lib/db-types.ts`.

- `sqldb`: `queryRow`/`queryOptionalRow`/`queryRows`/`queryScalar`/`execute`, `runInTransactionAsync`. Params are `$name` (never string-interpolated). Named locks via `@prairielearn/named-locks` on a separate connection. Audit via `models/audit-event.ts`.
- **Seams:** `IN ()` on an empty array, `eq(undefined)`, LEFT-JOIN nulls, pagination without `ORDER BY`; N+1 from per-row follow-up queries; a row not matching its Zod schema throws at the query boundary; pool exhaustion queues requests.

## 8. Realtime (socket.io)

**Model:** push updates to the page over socket.io, scoped by namespace/room; Redis adapter fans out across servers.

- `lib/socket-server.ts` inits `io` (Redis pub/sub adapter if configured, else in-memory single-server). Namespace ≈ the URL context (e.g. course instance); room ≈ the entity viewed (assessment instance). Emitters: `externalGradingSocket.ts`, `serverJobProgressSocket.ts`, render/grade updates.
- **Seams:** a grading job that finishes before the socket connects → the page never updates; stale room membership on unclean disconnect; Redis loss silently drops cross-server broadcast; room-id reuse leaks updates across contexts.

## 9. Cross-cutting conventions

- **Config:** Zod schema with defaults in `lib/config.ts`; sources env → file → AWS IMDS/Secrets Manager; `setLocalsFromConfig` exposes a subset. `NODE_ENV !== 'production'` ⇒ dev mode (dev login, file-watch sync, verbose logs, element cache off, no HTTPS).
- **Logging:** `@prairielearn/logger` singleton (error/warn/info/verbose/debug), structured; per-request response id correlates request/response/error; `addFileLogging` adds a timestamped JSON file transport (the trace-spine hook).
- **Monorepo:** `apps/` (prairielearn, grader-host, workspace-host) + 40+ `packages/` (postgres, logger, error, session, cache, html, migrations, opentelemetry, sentry). Errors: throw `HttpStatusError`; terminal handler renders the error page or JSON by Accept.
- **Seams:** silent config fallback to defaults on a typo'd env var (works locally, fails in prod); forgetting `NODE_ENV=production` runs prod in dev mode (weak auth, verbose logs); buffered logger writes may lag.

---

## How to use this when debugging

1. Map the symptom to a pattern above → you know the entry points and the likely seam.
2. Drop ring-0 traces at that pattern's entry point (use [control-surfaces.md](./control-surfaces.md) for the exact injection mechanics), carrying a correlation id across boundaries (esp. the code-caller in §3).
3. Run it and read the timeline — the seam list tells you what failure to expect.
