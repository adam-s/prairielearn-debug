### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#9471`](https://github.com/PrairieLearn/PrairieLearn/issues/9471)

**Summary:** The `file_edits.did_save` and `file_edits.did_sync` columns are dead schema — they have had no readers or writers since #8680 refactored the instructor file editor — and should be dropped.

**Affected area:** Database schema (`file_edits` table) + its Zod type (`FileEditSchema`). No user-facing surface.

**Background:** #8680 (`Refactor file editor`, merged as `37ec9d87c`) removed every read and write of these two columns: it dropped them from the `select_file_edit` query, removed the `fileEdit.didSave` / `fileEdit.didSync` assignments, and deleted the `update_did_save` / `update_did_sync` SQL blocks and their `queryAsync` calls. The columns have been carried as dead weight ever since.

**Confirm-unused (the gate from the upstream issue):** a full-repo grep for `did_save` / `did_sync` (and camelCase `didSave` / `didSync`) across TS, SQL, Python, sprocs and migrations returns **only definition sites** — the column DDL in `database/tables/file_edits.pg`, the original 2019 ADD migration, and the Zod `FileEditSchema` in `apps/prairielearn/src/lib/db-types.ts`. There is no `SELECT` / `INSERT` / `UPDATE` that names the columns and no property access anywhere. The only live SQL on the table (`instructorFileEditor.sql`) `INSERT`s 6 unrelated columns, `UPDATE`s only `deleted_at` / `job_sequence_id`, and its `SELECT fe.*` is never read for these fields.

**Expected:** The two unused columns are dropped via a migration, and the schema source of truth (`file_edits.pg`) and the Zod type stay consistent with the live database.

**Actual (before this change):** Both columns still exist in `file_edits`, in `file_edits.pg`, and in `FileEditSchema`, despite having no consumers.

**Environment:** Reproduced on `origin/master` @ `e21c3f14`. No persona / browser — schema-level change verified via PrairieLearn's own migration + schema-consistency tests.
