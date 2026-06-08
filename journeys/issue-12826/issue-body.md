### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#12826`](https://github.com/PrairieLearn/PrairieLearn/issues/12826)

**Summary:** Test maintenance — convert one test file away from vitest's chai-style `assert` to the `expect` API, per the upstream "Switch away from `assert` in tests" task.

**Affected area:** `apps/prairielearn/src/tests/editorUtil.test.ts` — the unit tests for `getDetailsForFile` (the editor library that derives course / course-instance / question / assessment metadata from a file path).

**Motivation (from upstream):**
1. Plain `assert` statements in tests are terse and harder to read than `expect`.
2. `expect` gives clearer failure diffs and matches the idiom already used by sibling unit tests (e.g. `lib/short-name.test.ts`, `lib/base64-util.test.ts`).
3. This converts one self-contained, coherent slice — surgical and reviewable, not a repo-wide sweep.

**Expected:** The file uses `expect(...)` assertions and no longer imports `assert`.

**Actual (before):** The file imports `assert` from `vitest` and uses `assert.equal(...)` in all four tests.

**Environment:** reproduced on `origin/master` @ `e21c3f14383b2a05ac3f01abb1a45c478cee96c6` · test-only (no persona / UI).
