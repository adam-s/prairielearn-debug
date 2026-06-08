# Fix summary — issue #15179: Add limits to fields in JSONSchema

**Task (not a bug):** PrairieLearn's Zod JSON schemas had no min/max on integer
fields. Per the maintainer's in-thread guidance (PR #15178, @nwalters512:
*"Nit, we could pretty easily make this `.min(0).max(65_535)`?"* on
`workspaceOptions.port`, then *"We can add limits in a follow-up PR."* → this
issue), add sensible, safe bounds.

## Slice
`infoQuestion` schema — the two Docker/external-grading integer fields where the
safe domain bound is unambiguous:

| Field | Before | After | Rationale |
|---|---|---|---|
| `workspaceOptions.port` | `z.number().int()` | `…​.min(0).max(65_535)` | TCP port domain; the maintainer's exact suggestion. Stored as Postgres `integer`. |
| `externalGradingOptions.timeout` | `z.number().int().optional()` | `…​.min(1).max(86_400)…` | Grading timeout (seconds) must be > 0; 86 400 = 24h, far above any real value (max in bundled content = 60) and the default runtime ceiling (600s, operator-configurable). |

**Scoped follow-up (NOT in this change):** string-length caps
(`image`/`home`/`entrypoint`) and the other schemas (`infoCourse`,
`infoCourseInstance`, `infoAssessment`, element configs). Deferred to keep this
change cleanly bounded and provably safe.

## Files changed
- `apps/prairielearn/src/schemas/infoQuestion.ts` — the two Zod bounds (source of truth).
- `apps/prairielearn/src/schemas/schemas/infoQuestion.json` — regenerated via
  `make update-jsonschema` (replaces the JS safe-int sentinels with the real bounds).
- `apps/prairielearn/src/schemas/infoQuestion.test.ts` — **new** acceptance test.

## RED → GREEN (acceptance test)
`QuestionJsonSchema.safeParse` on out-of-bounds vs in-bounds values.
- **RED on base** (no bounds): 6 "rejects out-of-range" cases FAIL — port
  `-1/65536/999999` and timeout `0/-1/86401` are *accepted* (`success: true`).
  `6 failed | 12 passed (18)`.
- **GREEN with fix**: out-of-range REJECTED at the right `path`, in-bounds
  (`0,22,3939,8080,65535` / `1,30,60,600,86400`) ACCEPTED, non-integer rejected.
  `18 passed (18)`.

## Why it's correct / safe
- No legitimate content rejected: a worktree-wide scan of **every** `info.json`
  found only `port ∈ {3939, 8080}` and `timeout ∈ {5,10,15,20,60}` — all inside
  the new bounds.
- **exampleCourse + testCourse both still sync** with the fix:
  `SYNC: complete jsonErr: false`.
- `port` floor is `.min(0)` (the maintainer's permissive choice); the `timeout`
  ceiling is generous enough to clear even raised-config installs.

## No regression
- `apps/prairielearn/src/tests/schemas.test.ts` — 36 passed (AJV compiles/validates the regenerated JSON).
- `apps/prairielearn/src/tests/sync/questionsSync.test.ts` — 44 passed (real sync path, incl. workspace/external-grading questions).
- `make check-jsonschema` (`gen-jsonschema.mts check`) — clean (committed JSON matches Zod output).
- Capped full `apps/prairielearn` vitest suite (`--maxWorkers=2`) — see PR (no failures absent on base).

## Blast radius
- The bounds only *narrow* what the schema accepts (reject impossible values);
  they change no parse output for valid input. Consumers of `port`/`timeout`
  (`sync/fromDisk/questions.ts` → `workspace_port` / `external_grading_timeout`,
  both Postgres `integer`) are unaffected — the values they receive are a strict
  subset of before.
- `defaultWorkspaceOptions` re-declares `port` as `.optional()` and parses `{}`,
  so the new `port` bound never fires there.

## UI / screenshots
N/A — schema-only change; no rendered surface or user-facing error-message text
changes (sync still reports `jsonErr: false` for valid content).

## Full suite (capped) — final tally
`vitest run --maxWorkers=2` over `apps/prairielearn`:
`Test Files 1 failed | 190 passed (191)` · `Tests 4 failed | 14097 passed (14101)`.
The only 4 failures are `gradingMethods.test.ts` "External" cases, all from
`connect ENOENT /var/run/docker.sock` (no Docker daemon in the warm test
container) — the documented known env baseline, present on base and independent
of this change. My acceptance test (18), `schemas.test.ts` (36),
`questionsSync.test.ts` (44), and `exampleCourseQuestionsComplete.test.ts` (176,
all workspace/grading questions) all passed.

## Published (fork-only — upstream untouched)
- Commit: `4c2db6f53` on branch `issue-15179`.
- Fork issue: https://github.com/adam-s/PrairieLearn/issues/126
- Fork PR:   https://github.com/adam-s/PrairieLearn/pull/127  (base `master` ← `issue-15179`, `closes #126`)
- Verified no PR/issue on `PrairieLearn/PrairieLearn`; `origin` never pushed.
