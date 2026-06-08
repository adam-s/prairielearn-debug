# Description

**What this fixes:** Adds a Zod schema for the external-grader result envelope and parses it
at the single ingestion boundary (`makeGradingResult`), so malformed grader output is
rejected with a clear error and downstream consumers receive a typed value — the follow-up
requested in #8836 (from #8835). No user-facing rendered surface changes, so no screenshots
(backend/grading-internals change; the code block + regression tests are the proof).

**Upstream issue:** [`PrairieLearn/PrairieLearn#8836`](https://github.com/PrairieLearn/PrairieLearn/issues/8836)

**Root cause / motivation:** `makeGradingResult`
(`apps/prairielearn/src/lib/externalGraderCommon.ts`) validated the grader envelope with
ad-hoc `typeof`/truthiness checks (only `succeeded` and `results.score`), and
`processGradingResult` (`externalGrader.ts`) takes the result as `any`. Fields the
`grader-host` actually sends (`received_time`/`start_time`/`end_time`, `gradable`,
`format_errors`, `timedOut`, `message`) were never type-checked, so a wrong-typed value
there was silently accepted as a successful grading.

**The change (before → after):**

```ts
// before — hand-written shape checks scattered through makeGradingResult, value stays `any`
let data: Record<string, any> = JSON.parse(...);
if (typeof data.succeeded !== 'boolean') {
  return makeGradingFailureWithMessage(jobId, data, "results did not contain 'succeeded' field.");
}
// …later…
let score = 0;
if (data.results.score != null) {
  if (typeof data.results.score === 'number' && !Number.isNaN(data.results.score)) {
    score = data.results.score;
  } else {
    return makeGradingFailureWithMessage(jobId, data, `score "${data.results.score}" was not a number.`);
  }
}

// after — one declarative schema is the contract; parse rejects malformed input clearly
const parsed = ExternalGradingResultsSchema.safeParse(rawJson);
if (!parsed.success) {
  const detail = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
  return makeGradingFailureWithMessage(
    jobId, rawJson,
    `Grading results did not match the expected format: ${detail}`,
  );
}
const data = parsed.data;               // typed, not `any`
// …
const score = data.results.score ?? 0;  // schema already guarantees number | null
```

The schema (`apps/prairielearn/src/lib/externalGraderResultSchema.ts`):

```ts
export const ExternalGradingResultsSchema = z
  .object({
    succeeded: z.boolean(),                       // the only structurally-required field
    received_time: z.string().nullish(),
    start_time: z.string().nullish(),
    end_time: z.string().nullish(),
    job_id: z.string().nullish(),
    timedOut: z.boolean().nullish(),
    message: z.string().nullish(),
    results: z
      .object({
        score: z.number().nullish(),              // real contract only when gradable
        gradable: z.boolean().nullish(),
        format_errors: z.union([z.string(), z.array(z.string())]).nullish(),
      })
      .catchall(z.any())                          // course code may attach arbitrary data
      .nullish(),
  })
  .catchall(z.any());                             // whole envelope is surfaced as feedback
```

**Why this is correct:**
- **Permissive where the contract is loose.** The authoritative envelope is `GradingResults`
  in `apps/grader-host/src/index.ts` (mirrored by `externalGraderLocal.ts`): only `succeeded`
  is always present; timing fields, `results`, etc. are optional. The inner `results` object
  is open-ended by design — `docs/externalGrading.md` says course code "may add any
  additional data to that object that you want" — so only `score`/`gradable`/`format_errors`
  are typed and `.catchall(z.any())` keeps everything else (`tests`/`output`/`images`/…).
  Top-level unknown keys are kept too, because the entire envelope is stored verbatim as
  `feedback`. Timing fields are `string` because the envelope arrives as JSON (over SQS the
  `grader-host` `Date`s serialize to ISO strings; local dev emits ISO strings directly).
- **Behavior-preserving.** The return shape is byte-identical; the semantic branches
  (`succeeded:false` → score-0 feedback; missing `results` → failure feedback) and null-byte
  stripping are unchanged. The two previously hand-checked errors (non-boolean `succeeded`,
  non-numeric `score`) are now caught by the schema and still routed through
  `makeGradingFailureWithMessage`.

**Regression check (blast radius):**
- **Changed symbol:** `makeGradingResult`, called by `externalGraderLocal.ts` (local dev) and
  `externalGraderResults.ts::processResults` (SQS/prod). Its `{ gradingId, grading }` output
  feeds `processGradingResult` (`externalGrader.ts`). Output shape unchanged → all three are
  unaffected.
- **Unchanged behavior:** the three existing `externalGraderCommon.test.ts` cases (missing
  `succeeded` → not succeeded; missing `results` → not succeeded; null-byte handling) pass
  unchanged.
- **Not touched:** `processGradingResult`'s `any` signature and the inner `results` deep
  shape — intentionally out of scope (see follow-up).
- **Red-team (siblings in the same class):** verified the schema still accepts not-gradable
  results, `results: null`, omitted timing fields, omitted/`null` score, and `format_errors`
  as a bare string — none of these legitimate shapes regress to a rejection.

**Tests (RED → GREEN):**
- `externalGraderResultIngestion.test.ts` (imports only `makeGradingResult`, so it runs on
  the base branch): malformed envelopes the ad-hoc parser *ignored* — a non-string timing
  field, a non-boolean `results.gradable`, a wrong-typed `results.format_errors` — are now
  rejected; two guardrails confirm legitimate shapes still pass.
  - **RED on base (`e21c3f14`):** 3 failed / 2 passed (base silently accepts the malformed
    envelopes: `expected true to be false`).
  - **GREEN with fix:** 5/5.
- `externalGraderResultSchema.test.ts` (11 cases): schema accepts the full documented results
  shape + arbitrary extra data, not-gradable / null-results / omitted-times / null-score;
  rejects missing/non-boolean `succeeded` and non-numeric `score`.
- **No regression:** neighbors green (`externalGraderCommon.test.ts` 3/3,
  `externalGraderDeadLetters.test.ts` 7/7); `tsgo --noEmit` clean; capped full suite
  (`vitest run --maxWorkers=2`) shows no failures absent on the base branch (known env
  baseline: external-grader `docker.sock` tests, memory-cap fork-teardown timeouts).

**Scoped follow-up:**
- Tighten the inner `results` shape (typed `tests[]` / `images[]`, shared with the
  `<pl-external-grader-results>` element).
- Propagate the inferred type into `processGradingResult`'s signature, replacing its `any`
  (the original motivation in #8836).

**Alternatives considered:**
- Put the schema/parse in `processGradingResult` instead — rejected: that function consumes
  the *post-`makeGradingResult`* shape, not the raw grader envelope; the raw envelope (where
  malformed grader JSON first becomes a typed value) is the correct ingestion boundary.
- No DB query changed → no performance audit needed.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** —
  spec'd, implemented, and tested with Claude Code via the PrairieLearn debug harness;
  reviewed by the PR author.

# Testing

**Reproduction (before the fix):** on `e21c3f14`, run
`externalGraderResultIngestion.test.ts` — 3 assertions fail because malformed envelopes
(numeric `start_time`, string `gradable`, object `format_errors`) are silently accepted as
successful gradings.

**Verification (after the fix):** the same test passes 5/5; the 11-case schema test passes;
neighbors (`externalGraderCommon.test.ts`, `externalGraderDeadLetters.test.ts`) and the
capped full suite show no failures absent on base; `tsgo --noEmit` is clean.
