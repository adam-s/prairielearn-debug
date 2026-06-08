# issue-15179: Add limits to fields in JSONSchema (TASK, not a bug)

Source: https://github.com/PrairieLearn/PrairieLearn/issues/15179
Origin Nit: https://github.com/PrairieLearn/PrairieLearn/pull/15178#discussion_r3358023203

## Spec
PrairieLearn's JSON schemas are authored as Zod schemas under
`apps/prairielearn/src/schemas/*.ts` and compiled to JSON Schema (AJV / editor
tooling) via `scripts/gen-jsonschema.mts` into `schemas/schemas/*.json`. Integer
and string fields currently carry **no min/max** — so an `info.json` can declare,
e.g., a Docker `port` of `999999999` or a negative grading `timeout` and the
schema accepts it. The maintainer's in-thread Nit (@nwalters512) on PR #15178 was
specifically on `workspaceOptions.port` ("The port number used in the Docker
image"): *"Nit, we could pretty easily make this `.min(0).max(65_535)`?"*, with a
follow-up "We can add limits in a follow-up PR." referencing this issue.

This is a TASK: there is no failure to reproduce. The "RED" is that the
capability (bounds rejection) does not exist yet.

## Slice (one coherent, maintainer-pointed cut)
**`infoQuestion` schema — the Docker/external-grading integer fields**, where the
safe domain bound is unambiguous:
- `workspaceOptions.port` → `.min(0).max(65_535)` — the maintainer's exact
  suggestion. A TCP port is 0–65535; stored as Postgres `integer`
  (`questions.pg`: `workspace_port: integer`, `sync_questions.sql`:
  `(... ->> 'workspace_port')::integer`). Course values seen: 3030/3939/8080.
- `externalGradingOptions.timeout` → `.int().positive()` floor + a generous
  `.max()`. A grading timeout in seconds must be > 0; values seen ≤ 135. The
  runtime ceiling (`config.externalGradingMaximumTimeout`, default 600s) is
  **operator-configurable**, so the schema max must be generous enough never to
  reject content on installs that raised it — bound at 86_400 (24h), far above
  any plausible value yet domain-sane and within int4.

**Scoped follow-up (documented in the PR, NOT done here):** the same pass for
string-length caps on `image`/`home`/`entrypoint`, and the other schemas
(`infoCourse`, `infoCourseInstance`, `infoAssessment`, element configs). Deferred
to keep this change cleanly bounded and provably safe.

## Why this is correct / safe (no legitimate content rejected)
- `port` bound = TCP domain max; every example/test-course value (8080, 3939,
  3030) is far inside `[0, 65535]`.
- `timeout` bound is a floor (`> 0`, which all real values satisfy) plus a
  ceiling (86_400) chosen above both the largest real value (135) and the default
  runtime config ceiling (600), so it cannot reject content even on
  raised-ceiling installs.
- The bundled **exampleCourse must still sync** — proven by the sync test suite.
- Bounds added in the Zod source; `make update-jsonschema` regenerates the
  committed `infoQuestion.json` so `make check-jsonschema` stays green.

## Established idiom mirrored
`accessControl.ts` (`credit: z.number().int().min(0).max(200)`),
`infoAssessment.ts` (`.gte(0).lte(100)`), and `infoQuestion.ts` itself
(`name: z.string().min(3).max(255)`, `authors.max(10)`) already use this exact
pattern — the change mirrors it rather than inventing a new style.

## Plan / layer
This lives under `apps/prairielearn/src` (hot-reloads; NOT a baked package). The
proof layer is PL's own vitest, not the browser:
- **Acceptance test** (`infoQuestion.test.ts`): `QuestionJsonSchema.safeParse`
  — out-of-bounds `port`/`timeout` REJECTED (RED on base: currently `success`),
  in-bounds ACCEPTED (GREEN with fix). Mirrors `validation.test.ts` idiom.
- **No-regression:** `schemas.test.ts` (AJV compile/validate of generated JSON),
  `questionsSync.test.ts` (real sync path), `check-jsonschema`, capped full
  vitest suite; exampleCourse sync.

Ring-0 suspect (the edit site): `apps/prairielearn/src/schemas/infoQuestion.ts`
(`WorkspaceOptionsJsonSchema.port`, `ExternalGradingOptionsJsonSchema.timeout`).

## Expected vs Actual (capability framing)
- Expected: schema rejects an out-of-range port / non-positive timeout.
- Actual (base): both accepted — no bounds present.

## REFLECT (generalize) — outcome: change nothing
Candidates considered and why each was dropped (none survived all three tests:
generalizes / no contradiction / leaves the set leaner):
- "Regenerate committed/derived artifacts + run the repo's consistency check after
  editing the source-of-truth" — already covered by BUILD's stale-baked-artifact /
  single-source-of-truth invariant; adding it duplicates → not leaner.
- "For a TASK, write the acceptance test red-on-base first" — the red→green
  principle is already present; a TASK-specific branch risks bloat/contradiction.
- "Prove a chosen bound against all real data; prefer the permissive end when a
  downstream ceiling is operator-configurable" — a narrower restatement of
  Smallest-sufficient-fix + red-team-siblings; not leaner.
Silence is the correct result here. No `.claude` change applied.
