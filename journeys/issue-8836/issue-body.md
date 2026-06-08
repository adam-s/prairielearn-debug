### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#8836`](https://github.com/PrairieLearn/PrairieLearn/issues/8836)

**Summary:** The external-grader result envelope (the JSON a grading container produces,
wrapped by `grader-host` and delivered to PrairieLearn) is parsed loosely with ad-hoc
`typeof`/truthiness checks in `makeGradingResult`, and `processGradingResult` receives it as
`any`. This is the follow-up requested in #8836 (from #8835): add Zod validation of the
grading result at ingestion so the parsing is simpler and more robust, and malformed grader
output is rejected with a clear error instead of being silently mis-handled.

**Affected area:** external grading result ingestion —
`apps/prairielearn/src/lib/externalGraderCommon.ts` → `makeGradingResult`, consumed by
`processGradingResult` (`externalGrader.ts`) for both the local-dev grader
(`externalGraderLocal.ts`) and the SQS/production path (`externalGraderResults.ts`).

**Current behavior:**
- `makeGradingResult` validates only `succeeded` (must be boolean) and `results.score` (must
  be a number) with hand-written checks, then hands the rest downstream as
  `Record<string, any>`.
- Fields the grader-host actually sends — `received_time`/`start_time`/`end_time`,
  `gradable`, `format_errors`, `timedOut`, `message` — are never type-checked. A
  wrong-typed value there (e.g. a numeric `start_time`, a string `gradable`, an object
  `format_errors`) is silently accepted and passed through as a successful grading.

**Expected behavior:**
- A single Zod schema defines the envelope contract; `makeGradingResult` parses against it.
- The schema is **permissive where the contract is loose** (per
  [`docs/externalGrading.md`](https://github.com/PrairieLearn/PrairieLearn/blob/master/docs/externalGrading.md):
  only `score`/`gradable` have a real contract; course code "may add any additional data"),
  so every shape a real grader legitimately produces is accepted.
- Only genuinely malformed input is rejected, with a clear, structured error message.
- Downstream gets a typed value (the inferred schema type), which is the prerequisite for
  removing the `any` on `processGradingResult` noted in #8836.

**Environment:** reproduced on `master` (commit `e21c3f14`); backend/grading-internals
change, no UI. A live external grader is not required — the parser is verified at the slice
layer with valid + malformed sample result JSON.
