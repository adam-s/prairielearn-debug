# issue-5551 — Throw an error if extra params are passed to a database query

Source: https://github.com/PrairieLearn/PrairieLearn/issues/5551

## Problem (as reported, 2022-03-30)
PrairieLearn's query wrapper throws when a query references a named param that
is **missing** (`Missing parameter: X`), but historically did **not** throw when
the params object contained a key the query **never uses**. Unused params hide
subtle bugs (a typo'd key silently does nothing), so the wrapper should error on
them too.

## Reproduce
1. Call a DB query wrapper with a named-param object containing a key the SQL
   doesn't reference, e.g. `execute('SELECT 33;', { unused_param: true })`.
2. Historically: silently succeeded. With the fix: throws.

## Expected vs Actual
- Expected (issue): throw an error naming the unused param(s).
- Actual (2022): silently accepted.

## Root-cause hypothesis
The param-binding function (`paramsToArray`) only validated **presence** of
referenced params, never **absence** of usage for supplied params. Fix = a
post-pass diffing supplied keys vs used keys, throwing if any remain.

Ring-0 suspect file: `packages/postgres/src/pool.ts` :: `paramsToArray()`.
Layer: TS query wrapper (not SQL plan, not Python). Slice-testable — no DB needed.

## Status on current master (base e21c3f14): ALREADY RESOLVED
The requested behavior is present, enabled, and tested on current upstream:

- `paramsToArray(sql, params, errorOnUnusedParameters)` — when the toggle is
  true it computes `difference(Object.keys(params), Object.keys(map))` and
  throws `Unused parameters in SQL query: [...]` (pool.ts:115-120).
- Toggle plumbed via `PostgresPoolConfig.errorOnUnusedParameters` (pool.ts:19),
  stored on the pool (pool.ts:181, set pool.ts:193), passed into every query
  path (pool.ts:305, 956).
- **Enabled in the app in dev mode**: `apps/prairielearn/src/server.ts:2367`
  → `errorOnUnusedParameters: config.devMode`.
- **Enabled in all tests**: `packages/postgres/src/test-utils.ts:77` and
  `apps/prairielearn/src/tests/helperDb.ts:47`.
- **Regression test already exists**: `packages/postgres/src/pool.test.ts:82`
  — "rejects unused parameters in testing".

Resolved by **PR #9841 "feat: warn when SQL parameters are unused"** (merged
2024-05-17, Dave Mussulman). #9841 did NOT reference #5551, which is why #5551
stayed open. The issue asked to "throw an error"; the current code does throw —
the literal ask is satisfied.

→ Outcome: "appears resolved" fork-issue path. File a fork issue with the
empirical proof, link upstream #5551, suggest closing it (resolved by #9841).
No code-change PR — there is nothing to fix.

## Empirical evidence
1. **Slice probe** (`journeys/issue-5551/slice-probe.mjs`, log in
   `/tmp/prairielearn-debug/issue-5551/logs/slice-probe.log`): drives a verbatim
   copy of `paramsToArray` directly. Proves toggle OFF returns silently (old
   behavior #5551 reported), toggle ON throws `Unused parameters in SQL query:
   ["unused_param"]`, missing-param still throws either way, all-used + array
   params unaffected. ALL PASS.
2. **PL's own test** (`packages/postgres/src/pool.test.ts`) run in the warm
   container: 67/67 pass, including "rejects unused parameters in testing".

## Issue body (verbatim, original)
```
Currently, we [throw an error](https://github.com/PrairieLearn/PrairieLearn/blob/e4aacec5e5c39160353609d4c6d38cb35bc646f3/prairielib/lib/sql-db.js#L76) if the params given to a database query are missing a value that the query expects. However, we don't do the opposite; that is, we don't error if some param `X` is provided but never used in the query. Passing extra params can be a source of subtle bugs, so we should in fact do this.
```
