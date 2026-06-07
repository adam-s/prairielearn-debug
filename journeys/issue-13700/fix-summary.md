# Fix summary — issue-13700

**Upstream:** https://github.com/PrairieLearn/PrairieLearn/issues/13700 — "Model functions don't uniformly consider `deleted_at`"
**Base:** `master` @ `e21c3f14` · **Branch:** `issue-13700`

## Root cause (one sentence)
`select_course_instance_by_id` does not filter `deleted_at` (its siblings `_by_short_name`/`_by_enrollment_code`/`_by_uuid` do), so the public course-instance copy handler — which fetches the source via `selectOptionalCourseInstanceById` and guards only on `share_source_publicly` — copies a soft-deleted-but-still-public course instance, ending in a 500 on the file-transfer page.

## Scope decision
Per instructions, scoped to ONE concrete reproducible case rather than a sweeping audit. The raw-by-id selector is intentionally deleted-agnostic (admin billing GET page and sync rely on reading deleted rows), so the fix lives at the single consumer that should reject deleted rows but didn't. Mirrors the established public-question copy idiom (`select_question` requires `q.deleted_at IS NULL`).

## Fix
`apps/prairielearn/src/pages/instructorCopyPublicCourseInstance/instructorCopyPublicCourseInstance.ts`:
```ts
- if (!fromCourseInstance?.share_source_publicly) {
+ if (!fromCourseInstance?.share_source_publicly || fromCourseInstance.deleted_at !== null) {
    throw new error.HttpStatusError(404, 'Not Found');
  }
```
No SQL changed → no query-performance audit needed.

## Empirical evidence (before/after, real runs)
- **DB-layer asymmetry** (the issue's literal claim), on one soft-deleted `share_source_publicly` row (id 1):
  - `select_course_instance_by_id` → **1 row** (deleted instance leaks through)
  - `select_course_instance_by_short_name` → **0 rows** (filtered by `deleted_at`)
  - Artifact: `/tmp/prairielearn-debug/issue-13700/logs/db-asymmetry.txt`
- **Route-level regression test** (`courseEditor.test.ts`, new case):
  - **RED on base:** `AssertionError: expected 500 to equal 404` — copy accepted, file transfer initiated, file-transfer page 500'd (`Incorrect rowCount: 0` @ `instructorFileTransfer.ts:96`). 140/141 pass.
  - **GREEN with fix:** route returns 404; **141/141 pass**.

## Regression test
`apps/prairielearn/src/tests/courseEditor.test.ts` → describe "Copy a publicly-shared but soft-deleted course instance" → "returns 404 instead of copying the deleted course instance". Reuses the file's shared-course fixture, soft-deletes the shared CI (id 2), POSTs the copy, asserts 404.

## Neighbors + triage
Whole `courseEditor.test.ts` file: 141/141 with fix (the 3 existing public-copy cases that copy a *non-deleted* CI still pass → fix doesn't break the normal path). No neighbor failures.

## Red-team
- Non-deleted public CI still copyable → existing tests green.
- Deleted CI now 404 (was 500/transfer).
- Shared selector left unchanged → admin GET (needs deleted rows) and `trpc/course/questions.ts` (does own deleted check) unaffected; `copyCourseInstanceBetweenCourses` has a single caller.

## Checks
- `tsc --noEmit`: no errors for changed files.
- `prettier --check`: clean.
- (eslint not run: repo has no resolvable `eslint.config.*` in the container — environmental; change is trivial/idiomatic.)

## Double-up
No open upstream PR for #13700 (issue timeline + `gh pr list` searched). No blind-compare needed.

## Generalize candidate
See REFLECT note in final report. Candidate: "A deleted-agnostic by-id/primary-key fetch is a deliberate exception; before adding a `deleted_at` filter to it, trace its consumers — fix the consumer that wrongly trusts it rather than the shared selector, and mirror the sibling path that already filters." Held against the three tests below.
