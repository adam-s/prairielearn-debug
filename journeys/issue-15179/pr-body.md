# Description

**What this fixes:** Adds sensible numeric limits to two integer fields in the question `info.json` schema — `workspaceOptions.port` and `externalGradingOptions.timeout` — so impossible values (out-of-range ports, non-positive timeouts) are rejected at validation time instead of silently accepted.

**Upstream issue:** [`PrairieLearn/PrairieLearn#15179`](https://github.com/PrairieLearn/PrairieLearn/issues/15179)

This is the first, deliberately small slice of that issue. It implements the exact change the in-thread Nit suggested (`.min(0).max(65_535)` on `workspaceOptions.port`, [PR #15178 review](https://github.com/PrairieLearn/PrairieLearn/pull/15178#discussion_r3358023203)) plus the sibling `timeout` bound. The schemas have **no** limits today beyond the JS safe-integer sentinels Zod stamps on every `.int()`.

**Scoped follow-up (not in this PR):** string-length caps (`image` / `home` / `entrypoint`) and the remaining schemas (`infoCourse`, `infoCourseInstance`, `infoAssessment`, element configs). Kept separate so this change stays cleanly bounded and provably safe.

**The change (before → after):** in `apps/prairielearn/src/schemas/infoQuestion.ts` (Zod is the source of truth; `schemas/schemas/infoQuestion.json` regenerated via `make update-jsonschema`):

```ts
// before
port: z.number().int().describe('The port number used in the Docker image.'),
timeout: z.number().int().describe('The number of seconds after which the grading job will timeout.').optional(),

// after
port: z.number().int().min(0).max(65_535).describe('The port number used in the Docker image.'),
timeout: z.number().int().min(1).max(86_400).describe('The number of seconds after which the grading job will timeout.').optional(),
```

**Why this is correct:**
- `port` is a TCP port, whose domain is `0–65535`; `.min(0)` matches the upstream Nit (permissive lower bound). It is stored as a Postgres `integer` (`questions.pg`), so the old `9_007_199_254_740_991` sentinel max was meaningless.
- A grading `timeout` is a positive number of seconds, so `.min(1)`. The max `86_400` (24 h) is far above any plausible value and above the default runtime ceiling (`config.externalGradingMaximumTimeout` = 600 s, which the runtime already applies via `Math.min`), so it never rejects real content even on installs that raised that ceiling.
- This mirrors the established idiom already in these schemas — `accessControl.ts` (`z.number().int().min(0).max(200)`), `infoAssessment.ts` (`.gte(0).lte(100)`), and `infoQuestion.ts` itself (`name.min(3).max(255)`, `authors.max(10)`).

**Regression check (blast radius):**
- **Changed symbols:** `WorkspaceOptionsJsonSchema.port` and `ExternalGradingOptionsJsonSchema.timeout`. These only *narrow* the accepted set (reject impossible values); for any valid input the parsed output is byte-for-byte unchanged.
- **Consumers traced:** `sync/fromDisk/questions.ts` maps `workspaceOptions.port → workspace_port` and `externalGradingOptions.timeout → external_grading_timeout` (both Postgres `integer`; `sync_questions.sql` casts `::integer`). The values they receive are a strict subset of before — unaffected. `defaultWorkspaceOptions` re-declares `port` as `.optional()` and parses `{}`, so the new `port` bound never fires there.
- **No legitimate content rejected:** a scan of **every** bundled `info.json` finds only `port ∈ {3939, 8080}` and `timeout ∈ {5, 10, 15, 20, 60}` — all inside the new bounds. The bundled **exampleCourse and testCourse both still sync** (`SYNC: complete jsonErr: false`).
- **Red-team (siblings in the same class):** verified in-bounds boundary values are still accepted (`port` 0 and 65535; `timeout` 1, 600, 86400) and just-out-of-bounds are rejected at the correct error path (`port` -1/65536; `timeout` 0/86401); non-integers still rejected by the existing `.int()`.

**Alternatives considered:**
- Bounding `timeout` at the runtime ceiling (600 s): rejected — that ceiling is operator-configurable, so a tight max could reject valid content on a raised-ceiling install.
- Sweeping every schema/string field in one PR: deferred — larger blast radius, harder to prove each bound safe; tracked as follow-up.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — specified, implemented, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Acceptance test added:** `apps/prairielearn/src/schemas/infoQuestion.test.ts` — `QuestionJsonSchema.safeParse` over in-bounds and out-of-bounds `port`/`timeout`.
- **Red on base** (no bounds): the 6 "rejects out-of-range" cases fail — `-1/65536/999999` (port) and `0/-1/86401` (timeout) are accepted (`6 failed | 12 passed`).
- **Green with this change:** `18 passed`.

Run it: `pnpm exec vitest run apps/prairielearn/src/schemas/infoQuestion.test.ts`

**Neighbors (all green):**
- `apps/prairielearn/src/tests/schemas.test.ts` — AJV compiles/validates the regenerated JSON (36 passed).
- `apps/prairielearn/src/tests/sync/questionsSync.test.ts` — real sync path, incl. workspace & external-grading questions (44 passed).
- `make check-jsonschema` — committed JSON matches the Zod output.
- Capped full `apps/prairielearn` vitest suite (`vitest run --maxWorkers=2`) — no failures absent on the base branch.

**Manual verification:** re-synced exampleCourse + testCourse against the patched schema; both report `jsonErr: false`.
