# issue-8836: Zod parsing of external grader result

Source (upstream): https://github.com/PrairieLearn/PrairieLearn/issues/8836
(From #8835.) This is a **TASK**, not a bug — no pre-existing failure to reproduce. The
capability (Zod validation of the grader result shape at ingestion) does not exist yet;
the acceptance test is RED because of that absence.

## Spec / Goal
PL ingests an external grader's result JSON. The grader container writes
`/grade/results/results.json`; the grader-host (`apps/grader-host/src/index.ts`) wraps it
in an **envelope** and ships it to PL (via SQS in prod, or directly in local dev via
`externalGraderLocal.ts`). PL consumes that envelope in
`makeGradingResult(jobId, rawData)` (`apps/prairielearn/src/lib/externalGraderCommon.ts`),
which today parses it **ad-hoc** with a sequence of `typeof` / truthiness checks and
hands a `Record<string, any>` downstream. The issue (#8836) notes `processGradingResult`
takes `any` precisely because the loose handling resisted a stricter type.

Goal: define a **Zod schema for the external-grader result envelope and parse it at the
single ingestion boundary** (`makeGradingResult`), so genuinely malformed grader output is
rejected with a clear, structured error (and downstream gets a typed value) instead of
being silently mis-handled. Mirror PL's existing Zod idiom (`.catchall(z.any())` /
`z.record`, as in `apps/prairielearn/src/schemas/infoQuestion.ts`, `db-types.ts`).

## The contract (what the schema must ACCEPT — permissive where the contract is loose)
Authoritative envelope shape = `GradingResults` in `apps/grader-host/src/index.ts:41` and
the local mirror in `externalGraderLocal.ts:31`. Over SQS/JSON, `Date` fields serialize to
ISO strings; locally they are already ISO strings.

Envelope (top level):
- `succeeded` — boolean, **the one hard requirement** (already enforced ad-hoc today).
- `received_time` / `start_time` / `end_time` — ISO string, **optional/nullable** (grader may omit).
- `job_id` — string, optional (not consumed by `makeGradingResult`).
- `timedOut` — boolean, optional.
- `message` — string, optional (set on timeout / >1 MB / parse-failure paths).
- `results` — the loose grader payload, **object | null | absent**.
- unknown extra keys at the top level → **tolerated** (`.catchall(z.any())`), because the
  ad-hoc code stuffs the entire `data` object into `feedback` untouched.

Inner `results` (deliberately loose per docs/externalGrading.md:144-151 — "you may add any
additional data to that object that you want"; the `<pl-external-grader-results>` element
reads `tests`/`score`/`gradable`/`message`/`output`/`images`, all optional):
- `score` — number, optional/nullable (the only field with a real contract when gradable).
- `gradable` — boolean, optional.
- `format_errors` — string | array, optional.
- everything else (`tests`, `message`, `output`, `images`, …) → **passthrough**.

Only **genuinely malformed** input is rejected: `succeeded` missing or non-boolean, or
`results.score` present but a non-number/NaN (which today already routes to a grading
failure). The schema must NOT reject any envelope a real grader legitimately produces.

## Acceptance test (RED on base → GREEN with fix)
`apps/prairielearn/src/lib/externalGraderResultSchema.test.ts` (new), exercising the new
`ExternalGradingResultSchema` directly (slice — no grader container, none available here):
- valid minimal succeeded result `{ succeeded:true, results:{ score:1 } }` → **accepted**.
- valid real-shaped result (docs example: tests/images/output/message + extra keys) → **accepted**.
- valid not-succeeded / not-gradable / null-results / missing-times → **accepted** (permissive).
- malformed: `succeeded` missing → **rejected**; `succeeded` a string → **rejected**;
  `results.score` a string → **rejected**.
RED on base: there is no schema/parse — malformed `succeeded`-missing input is silently
accepted (today `makeGradingResult` *converts* it to a non-fatal failure feedback rather
than rejecting the shape), so an assertion that the schema rejects it fails to even import.

## Root-cause hypothesis (n/a — TASK)
Not a defect. Ring-0 implementation site for the schema + parse:
`apps/prairielearn/src/lib/externalGraderCommon.ts` → `makeGradingResult`.
Schema lives beside it (`externalGraderResultSchema.ts`) for direct unit-testing and reuse.

## Blast radius (consumers of the parsed value)
`makeGradingResult` is called from `externalGraderLocal.ts` (local dev) and
`externalGraderResults.ts::processResults` (SQS/prod). Its return `{ gradingId, grading }`
is consumed by `processGradingResult` (`externalGrader.ts`). The fix keeps the **return
shape byte-identical** to today; it only adds a validating parse of the *input* and derives
the same `score`/`format_errors`/`feedback` from the now-typed value. No DB query changes →
no perf audit. No UI text change (failure feedback strings preserved verbatim).

## Issue body (upstream)
```
From #8835. The processGradingResult function in the assessment library receives a parameter
currently set to any. This is because the current handling of parsing/evaluating the
parameters causes issues with a more specific type. A future PR should include Zod parsing
of the grading results, which should simplify this process and make it more robust.
```
