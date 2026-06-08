# Description

**What this fixes:** Drops two `file_edits` columns — `did_save` and `did_sync` — that have had no readers or writers since the file-editor refactor in #8680, plus the matching schema/type definitions.

**Upstream issue:** [`PrairieLearn/PrairieLearn#9471`](https://github.com/PrairieLearn/PrairieLearn/issues/9471)

**Confirm-unused (the gate from the issue):** a full-repo grep for `did_save` / `did_sync` (and camelCase `didSave` / `didSync`) across TS, SQL, Python, sprocs and migrations returns **only definition sites** — the column DDL in `database/tables/file_edits.pg`, the 2019 ADD migration, and the Zod `FileEditSchema` in `apps/prairielearn/src/lib/db-types.ts`. No `SELECT` / `INSERT` / `UPDATE` names the columns and nothing reads them. `git show 37ec9d87c` (#8680) shows it removed them from the `select_file_edit` query, deleted the `fileEdit.didSave` / `didSync` assignments, and removed the `update_did_save` / `update_did_sync` SQL blocks. The only live SQL on the table (`instructorFileEditor.sql`) `INSERT`s 6 unrelated columns and `UPDATE`s only `deleted_at` / `job_sequence_id`.

**The change:**

```sql
-- new migration: apps/prairielearn/src/migrations/20260607153243_file_edits__did_save__did_sync__drop.sql
ALTER TABLE file_edits
DROP COLUMN IF EXISTS did_save,
DROP COLUMN IF EXISTS did_sync;
```

```diff
# database/tables/file_edits.pg
     deleted_at: timestamp with time zone
-    did_save: boolean default false
-    did_sync: boolean default false
     dir_name: text not null
```

```diff
# apps/prairielearn/src/lib/db-types.ts  (FileEditSchema)
   deleted_at: DateFromISOString.nullable(),
-  did_save: z.boolean().nullable(),
-  did_sync: z.boolean().nullable(),
   dir_name: z.string(),
```

**Why this is correct:**
- The columns are provably unused (grep above; #8680 removed the last consumers), so dropping them changes no behavior.
- The migration mirrors the established `__drop` idiom and the most recent prior column drop (#14383, `Drop questions.external_grading_enabled`): a timestamped `ALTER TABLE … DROP COLUMN IF EXISTS …`, with the column removed from both `database/*.pg` and the Zod type so the schema keeps a single source of truth.
- `IF EXISTS` makes the migration idempotent and safe against any environment that already lacks the columns.

**Regression check (blast radius):**
- **Changed symbols:** `file_edits.did_save` / `file_edits.did_sync` (DB columns) and the two `FileEditSchema` keys. Runtime consumers traced: `instructorFileEditor.sql` (never names them), `lib/editors.ts` (references neither the columns nor `FileEditSchema`), and the sync layer (never touches `file_edits`). The trimmed Zod keys have **no runtime consumer** — only `db-types.test.ts` validates the schema shape.
- **Unchanged behavior:** the full `file_edits` read / insert / soft-delete path used by the instructor file editor — covered green by `fileEditor.test.ts` (1318 tests).
- **Not touched:** the 2019 ADD migration (history) and every other `file_edits` column.
- **Red-team (siblings in the same class):** no other column on `file_edits` is unused — the rest are all read or written by `instructorFileEditor.sql` / `editors.ts`, so the drop does not generalize to a neighbor.

**Alternatives considered:**
- Leave the columns in place — rejected: the issue explicitly asks to drop them once confirmed unused, and dead schema accrues confusion and migration drift.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — confirmed-unused, implemented, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Acceptance test added (RED → GREEN):** `apps/prairielearn/src/migrations/20260607153243_file_edits__did_save__did_sync__drop.test.ts` — uses `helperDb.testMigration`: `beforeMigration` asserts both columns exist, `afterMigration` asserts both are gone.
- **RED on base** (without the migration): `afterMigration` fails — `AssertionError: expected true to be false` (the columns persist). The `beforeMigration` half passes, confirming the columns are present on base.
- **GREEN with this change:** `1 passed`.
- Run: `pnpm exec vitest run apps/prairielearn/src/migrations/20260607153243_file_edits__did_save__did_sync__drop.test.ts`

**Schema consistency (no-regression backstop):** `database.test.ts` ("should match the database described in /database") and `db-types.test.ts` ("matches Zod schema keys") both pass — they run all migrations against a fresh DB and diff the live schema against `database/*.pg` and the Zod types, so they validate the migration + both edits end-to-end.

**Neighbors:** `fileEditor.test.ts` (1318 passed), the `src/lib/` suite (1032 passed / 48 files), and `src/migrations/` + `src/batched-migrations/` (7 passed) all stay green. `tsgo --build` type-check passes with no errors.

**Migration applies cleanly:** recorded as applied on a fresh DB boot; idempotent (`DROP COLUMN IF EXISTS` → `NOTICE … skipping` on re-run, no error).

**Performance:** `DROP COLUMN` has no query-plan impact — it removes attributes, adds no scan, drops no index, and changes no `WHERE`/`JOIN`/`ORDER`/`GROUP`.
