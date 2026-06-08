# Fix summary — issue-8836: Zod parsing of external grader result

## What
Defined a Zod schema for the external-grader **result envelope** and parse it at the single
ingestion boundary, `makeGradingResult` (`apps/prairielearn/src/lib/externalGraderCommon.ts`).
Genuinely malformed grader output is now rejected with a clear, structured error and
downstream consumers receive a typed value, instead of the previous ad-hoc
`typeof`/truthiness checks over a `Record<string, any>`.

This is the follow-up requested in upstream #8836 (from #8835): `processGradingResult`'s
param is `any` because the loose handling resisted a stricter type; a declarative schema at
ingestion simplifies the parsing and makes it more robust.

## Where
- **New:** `apps/prairielearn/src/lib/externalGraderResultSchema.ts` —
  `ExternalGradingResultsSchema` (+ inferred `ExternalGradingResults` type).
- **Changed:** `apps/prairielearn/src/lib/externalGraderCommon.ts` — `makeGradingResult`
  now `safeParse`s the envelope via the schema; the ad-hoc `succeeded`/`score` type checks
  and the 11-line score-validation block collapse into the schema + a one-line `?? 0`.

## The schema (permissive where the contract is loose)
Authoritative envelope shape = `GradingResults` in `apps/grader-host/src/index.ts` and the
local mirror in `externalGraderLocal.ts`. Only `succeeded` is structurally required.
Timing fields (`received_time`/`start_time`/`end_time`), `job_id`, `timedOut`, `message`,
and `results` are all optional/nullable. The inner `results` object types only the three
fields PL interprets — `score` (number|null), `gradable` (boolean), `format_errors`
(string|string[]) — and uses `.catchall(z.any())` so course code may attach arbitrary
extra data (`tests`/`output`/`images`/…), exactly as `docs/externalGrading.md` promises.
Unknown top-level keys are likewise tolerated, since the whole envelope is surfaced to
students verbatim as `feedback`.

Only genuinely malformed input is rejected: missing/non-boolean `succeeded`, non-string
timing fields, non-numeric `score`, non-boolean `gradable`, or a wrong-typed `format_errors`.

## Behavior preserved
The return shape of `makeGradingResult` is byte-identical to before; the semantic branches
(`succeeded:false` → score-0 feedback; missing `results` → failure feedback) are unchanged;
null-byte stripping still runs before parsing; the `{ _external_grader: [...] }`
`format_errors` JSON and the full-envelope `feedback` are produced identically. The three
existing `externalGraderCommon.test.ts` cases pass unchanged.

## Proof (dual-test)
**Acceptance — RED→GREEN at the ingestion boundary**
`apps/prairielearn/src/lib/externalGraderResultIngestion.test.ts` imports only
`makeGradingResult` (so it compiles on base) and asserts that malformed envelopes the
ad-hoc parser *ignored* — a non-string timing field, a non-boolean `results.gradable`, a
wrong-typed `results.format_errors` — are now rejected, plus two guardrails that legitimate
shapes still pass.
- **RED on base (e21c3f14):** 3 failed / 2 passed — base silently accepts the malformed
  envelopes as successes (`expected true to be false`).
- **GREEN with fix:** 5/5 pass.

`apps/prairielearn/src/lib/externalGraderResultSchema.test.ts` (11 cases) exercises the
schema directly: accepts the full documented results shape + arbitrary extra data, accepts
not-gradable/null-results/omitted-times/null-score; rejects missing/non-boolean `succeeded`
and non-numeric `score`. GREEN with fix.

**No regression**
- Neighbors GREEN: `externalGraderCommon.test.ts` (3/3, unchanged),
  `externalGraderDeadLetters.test.ts` (7/7).
- `tsgo --noEmit` on `apps/prairielearn`: clean (exit 0).
- Capped full suite (`vitest run --maxWorkers=2`): no failures absent on base (known env
  baseline: external-grader `docker.sock` tests, memory-cap fork-teardown timeouts). See
  `/tmp/prairielearn-debug/issue-8836/logs/full-suite.log`.

## Blast radius
`makeGradingResult` is called from `externalGraderLocal.ts` (local dev) and
`externalGraderResults.ts::processResults` (SQS/prod). Its `{ gradingId, grading }` output
feeds `processGradingResult` (`externalGrader.ts`). Output shape unchanged → both callers
and the downstream consumer are unaffected.

## Scoped follow-up
The inner `results` object is left open (`.catchall(z.any())`) on purpose. Tightening
deep fields (e.g. a typed `tests[]` / `images[]` shape shared with the
`<pl-external-grader-results>` element) and propagating the inferred type into
`processGradingResult`'s signature (replacing its `any`) are natural next PRs.
