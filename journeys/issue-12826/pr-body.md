# Description

**What this does:** Converts `apps/prairielearn/src/tests/editorUtil.test.ts` from vitest's chai-style `assert` API to `expect`, one coherent slice of the upstream "switch away from `assert` in tests" task.

**Upstream issue:** [`PrairieLearn/PrairieLearn#12826`](https://github.com/PrairieLearn/PrairieLearn/issues/12826)

**Scope:** one test file (`apps/prairielearn/src/tests/editorUtil.test.ts`). Test-only — no production code touched, so there is zero production regression risk. Not a repo-wide sweep.

**The change (assert → expect mapping):**

```ts
// before
import { assert, describe, it } from 'vitest';
assert.equal(details.type, 'course');

// after
import { describe, expect, it } from 'vitest';
expect(details.type).toBe('course');
```

All 9 assertions follow the same mapping: `assert.equal(actual, expected)` → `expect(actual).toBe(expected)`. Every compared value is a string (`details.type` / `.ciid` / `.qid` / `.aid`), so `.toBe` (strict `===`) is the faithful equivalent and matches the sibling idiom. The now-unused `assert` import is dropped.

**Why this is correct:**
- Pure assertion-syntax change — the assertions test the exact same values with equivalent (strict-equality) semantics; nothing is weakened or removed.
- Mirrors the established `expect` idiom in neighboring unit tests (`lib/short-name.test.ts`, `lib/base64-util.test.ts`), which import `{ describe, expect, it }` and use `expect(...).toBe(...)`.
- Same number of tests pass before and after (4 → 4).

**Regression check (blast radius):**
- **Changed file:** `apps/prairielearn/src/tests/editorUtil.test.ts` only — a test file, imported by no other module.
- **Production code:** untouched. `lib/editorUtil.ts` and `getDetailsForFile` are unchanged.
- **Neighbors:** existing self-contained unit tests in the same directory stay green — `schemas.test.ts` (36 tests) and `workspaceDynamicFiles.test.ts` (5 tests), 41 tests total.
- **Red-team:** every converted line compares strings; `.toBe` cannot mask a value mismatch the old `assert.equal` would have caught (no number/string coercion is in play). No assertion was loosened.

# Testing

**In-container result (vitest in the warm Docker journey container):**
- Target file `apps/prairielearn/src/tests/editorUtil.test.ts`: **4 passed** before the change and **4 passed** after — GREEN stays GREEN, behavior unchanged, no assertions weakened.
- Neighbors `schemas.test.ts` + `workspaceDynamicFiles.test.ts`: **41 passed**.
- `grep` confirms no `assert` / `node:assert` remains in the converted file.

Run it: `vitest run apps/prairielearn/src/tests/editorUtil.test.ts`

**Screenshots:** N/A — no rendered surface is touched (assertion-syntax change in a unit test).

**Performance:** N/A — no SQL, query, or schema change.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — converted and verified in-container with Claude Code via the PrairieLearn debug harness.
