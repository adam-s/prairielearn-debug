# Appears resolved on master: Throw an error if extra params are passed to a database query

**Upstream issue:** PrairieLearn/PrairieLearn#5551 — <https://github.com/PrairieLearn/PrairieLearn/issues/5551>

> This is a fork-only close-suggestion filed from a debugging harness. It does
> not modify upstream. It documents that upstream #5551 appears already resolved
> on current `master`, with empirical proof, so a maintainer can decide whether
> to close it (resolved by #9841).

## TL;DR
Issue #5551 (opened 2022-03-30) asks that the DB query wrapper **throw when a
params object contains a key the SQL never uses** (it already threw on *missing*
params). On current `master` this behavior **is implemented, enabled, and
tested**. It was added by **PR #9841 "feat: warn when SQL parameters are
unused"** (merged 2024-05-17), which did not reference #5551 — likely why #5551
is still open.

## Where it lives now
`packages/postgres/src/pool.ts` — `paramsToArray(sql, params, errorOnUnusedParameters)`:

```ts
if (errorOnUnusedParameters) {
  const unusedKeys = difference(Object.keys(params), Object.keys(map));
  if (unusedKeys.length > 0) {
    throw new Error(`Unused parameters in SQL query: ${JSON.stringify(unusedKeys)}`);
  }
}
```

The toggle is plumbed and turned on where it matters:
- `PostgresPoolConfig.errorOnUnusedParameters` (pool.ts) → stored on the pool →
  passed into every query path.
- **App, dev mode:** `apps/prairielearn/src/server.ts` → `errorOnUnusedParameters: config.devMode`.
- **All tests:** `packages/postgres/src/test-utils.ts` and
  `apps/prairielearn/src/tests/helperDb.ts` set it `true`.
- **Existing regression test:** `packages/postgres/src/pool.test.ts` —
  *"rejects unused parameters in testing"*.

Note: #5551's title says "throw an error" and #9841's title says "warn", but the
shipped code **throws** — the issue's literal ask is satisfied.

## Proof (run in the harness on current master, base `e21c3f14`)

### 1. Slice probe — isolated `paramsToArray`, no DB
Verbatim copy of the function driven with crafted inputs:

```
PASS | A: extra param, errorOnUnusedParameters=FALSE (old/buggy: silently OK) -> RETURNED {"processedSql":"SELECT 33;","paramsArray":[]}
PASS | B: extra param, errorOnUnusedParameters=TRUE (fix: throws) -> THREW "Unused parameters in SQL query: ["unused_param"]"
PASS | B2: one used + one unused, TRUE -> THREW "Unused parameters in SQL query: ["b"]"
PASS | B3: all params used, TRUE -> RETURNED (no false positive)
PASS | C: missing param, FALSE -> THREW "Missing parameter: missing" (unchanged)
PASS | C2: missing param, TRUE -> THREW "Missing parameter: missing" (unchanged)
PASS | D: positional array params, TRUE -> RETURNED (unchanged — no unused check on arrays)
=== RESULT: ALL PASS ===
```

Case **A** is the original 2022 bug (silent accept); case **B** is the requested
behavior. The toggle is the only difference.

### 2. PL's own test — red ↔ green toggle, pinning the exact mechanism
Run `packages/postgres/src/pool.test.ts` in a warm container.

- **As shipped** (`errorOnUnusedParameters: true` in `test-utils.ts`):
  `67/67` pass, including *"rejects unused parameters in testing"*. **GREEN.**
- **Toggle flipped to `false`** (simulating pre-#9841 behavior): that single
  test goes **RED** —
  `× rejects unused parameters in testing` — while everything else stays green.
- **Restore to `true`:** green again (`69/69`).

That red↔green pins the resolving mechanism precisely: with the unused-param
check disabled the bug returns; with it enabled the issue's behavior holds.

## Suggested action
Close #5551 as **resolved by #9841**. (Optional follow-up: #5551 says "throw" and
#9841 says "warn" — the code throws, so the behavior is correct; only the
historical naming differs.)
