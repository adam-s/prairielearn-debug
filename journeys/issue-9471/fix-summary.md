# Fix summary — issue-9471: Drop unused `file_edits.did_save` / `did_sync`

## What
Drop two columns that have had no readers or writers since #8680 (`Refactor file
editor`, merged `37ec9d87c`):
- `file_edits.did_save`
- `file_edits.did_sync`

## STEP 0 — Confirm UNUSED (gate, PASSED)
Full-repo grep (all file types) for `did_save` / `did_sync` / `didSave` / `didSync`
returned **only definition sites**, no usage:

| Hit | Kind |
| --- | --- |
| `database/tables/file_edits.pg` (×2) | schema DDL — a *definition* |
| `apps/prairielearn/src/migrations/20190801120109_..._add.sql` (×2) | the original ADD migration — *history* |
| `apps/prairielearn/src/lib/db-types.ts` (×2) | Zod `FileEditSchema` — a *definition* |
| camelCase `didSave`/`didSync` | **none** |

`git show 37ec9d87c` proves #8680 removed every usage: the two columns left the
`select_file_edit` query, the `fileEdit.didSave`/`didSync` assignments were
deleted, and the `update_did_save`/`update_did_sync` SQL blocks + their
`queryAsync` calls were removed. In the current tree the only live SQL on the
table (`instructorFileEditor.sql`) `INSERT`s 6 columns (neither dropped),
`UPDATE`s only `deleted_at`/`job_sequence_id`, and `SELECT fe.*` is never read for
those fields. `editors.ts` references neither the columns nor `FileEditSchema`;
the sync layer never references `file_edits`. → **Truly unused. Proceed.**

## The change (3 files; mirrors prior column-drop PR #14383)
1. **Migration** (new) `apps/prairielearn/src/migrations/20260607153243_file_edits__did_save__did_sync__drop.sql`:
   ```sql
   ALTER TABLE file_edits
   DROP COLUMN IF EXISTS did_save,
   DROP COLUMN IF EXISTS did_sync;
   ```
2. **`database/tables/file_edits.pg`** — removed the two column lines.
3. **`apps/prairielearn/src/lib/db-types.ts`** — removed the two lines from
   `FileEditSchema` (single source of truth: no type names a dropped column).

## Acceptance — RED → GREEN (PL's own test harness)
New test `apps/prairielearn/src/migrations/20260607153243_file_edits__did_save__did_sync__drop.test.ts`
(PL's `helperDb.testMigration` idiom): `beforeMigration` asserts both columns
**exist**, `afterMigration` asserts both are **gone**.

- **RED on base** (migration `.sql` absent): `afterMigration` fails —
  `AssertionError: expected true to be false` (did_save still present). The
  `beforeMigration` half passes, proving the columns *are* present on base.
- **GREEN with migration**: `1 passed`.

Run: `PL_HOST_PORT=3012 ./scripts/run-pl-tests.sh --issue 9471 apps/prairielearn/src/migrations/20260607153243_file_edits__did_save__did_sync__drop.test.ts`

## Migration applies cleanly
- Recorded as applied in the live app DB on boot:
  `20260607153243_file_edits__did_save__did_sync__drop.sql | applied_at 2026-06-07 15:36:50`.
- Idempotent: re-running `ALTER TABLE file_edits DROP COLUMN IF EXISTS ...` →
  `NOTICE: ... does not exist, skipping` + `ALTER TABLE` (no error).
- App DB `file_edits` now has exactly the 10 columns in `file_edits.pg`.

## No regression
| Suite | Result |
| --- | --- |
| `database.test.ts` (live schema ⇄ `database/*.pg`) | **green** ("should match the database described in /database") |
| `db-types.test.ts` (live columns ⇄ Zod keys) | **green** ("matches Zod schema keys") |
| `fileEditor.test.ts` (the file_edits read/write/soft-delete path) | **1318 passed** |
| `src/lib/` sweep (where db-types.ts lives), maxWorkers=2 | **1032 passed / 48 files** |
| `src/migrations/` + `src/batched-migrations/` | **7 passed** |
| `tsgo --build` typecheck (compile-time consumers of dropped fields) | **exit 0, 0 errors** |

Bar met: no failures absent on base. (The `url.parse()` DeprecationWarning and the
dead-letter-queue log line are pre-existing env noise; suites pass green.)

## SQL performance audit
`DROP COLUMN` has **no query-plan impact** — it removes attributes, adds no scan,
drops no index, changes no WHERE/JOIN/ORDER/GROUP. (Postgres marks the column
dropped; no plan-affecting rewrite.) No new indexes or scans introduced.

## UI / screenshots
No UI surface — a column with zero readers/writers renders nothing. Per the
SQL-change rule, no before/after screenshots required. The journey's render-gate
(`01-course-admin-healthy.jpg`) only confirms the app is healthy post-drop.

## Blast radius
Empty: zero runtime readers/writers of the columns; the trimmed Zod fields have no
runtime consumer (only `db-types.test.ts` validates the schema shape). Symmetric
with the historical ADD migration; mirrors accepted column-drop PR #14383.
