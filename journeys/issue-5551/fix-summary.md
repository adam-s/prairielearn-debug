# fix-summary — issue-5551

## Issue
PrairieLearn/PrairieLearn#5551 — "Throw an error if extra params are passed to a
database query" (open since 2022-03-30).

## Outcome: ALREADY RESOLVED on current master (no fix needed)
The requested behavior is present, enabled, and tested on `master` (base
`e21c3f14`). No code change was made. Deliverable = fork close-suggestion issue.

## Root cause (1 sentence)
The query wrapper's `paramsToArray` once validated only *presence* of referenced
params; the unused-param check it lacked was added by upstream PR #9841 (merged
2024-05-17) as the `errorOnUnusedParameters` toggle, which throws
`Unused parameters in SQL query: [...]` and is enabled in dev mode + all tests —
but #9841 never linked #5551, so the issue stayed open.

## Resolving change
PR #9841 "feat: warn when SQL parameters are unused" (Dave Mussulman, 2024-05-17).
Mechanism in `packages/postgres/src/pool.ts` `paramsToArray()`:
```ts
if (errorOnUnusedParameters) {
  const unusedKeys = difference(Object.keys(params), Object.keys(map));
  if (unusedKeys.length > 0) {
    throw new Error(`Unused parameters in SQL query: ${JSON.stringify(unusedKeys)}`);
  }
}
```
Enabled at: `apps/prairielearn/src/server.ts` (`errorOnUnusedParameters: config.devMode`),
`packages/postgres/src/test-utils.ts`, `apps/prairielearn/src/tests/helperDb.ts`.

## Empirical proof
- **Slice** (`slice-probe.mjs`, log at
  `/tmp/prairielearn-debug/issue-5551/logs/slice-probe.log`): toggle OFF = silent
  accept (the 2022 bug); toggle ON = throws naming the unused key; missing-param
  and array-param paths unchanged. ALL PASS.
- **PL's own test** (`packages/postgres/src/pool.test.ts`, warm container,
  red↔green toggle):
  - shipped (`true`): 67/67 pass incl. "rejects unused parameters in testing" — GREEN.
  - flipped to `false`: that one test → RED (`× rejects unused parameters in testing`),
    rest green — proves the bug was real and pins the exact mechanism.
  - restored: 69/69 GREEN. Worktree left clean.

## Red-team / blast radius
N/A as a code change (no change made). The pre-existing feature's blast radius is
already bounded upstream: the throw only fires when `errorOnUnusedParameters` is
true (dev mode + tests), so production behavior is unaffected; positional array
params and the missing-param path are untouched.

## SQL performance audit
N/A — this is the TS query wrapper (param binding), not a query plan. No SQL
behavior changed.

## Double-up?
No open PR found for #5551. PR #9841 (the resolver) is already merged. Not a
double-up.
