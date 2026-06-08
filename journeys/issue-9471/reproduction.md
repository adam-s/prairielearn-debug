# issue-9471: Drop unused `file_edits.did_save` and `file_edits.did_sync` columns

Source: https://github.com/PrairieLearn/PrairieLearn/issues/9471

> This is a **cleanup TASK**, not a bug. There is no failure to reproduce — the
> work is: (0) confirm the two columns are truly unused, (1) write an acceptance
> test that is RED on base, (2) ship the smallest idiomatic migration + schema
> updates, (3) prove RED→GREEN with no regression.

## Spec
After #8680 (`Refactor file editor`, merged as `37ec9d87c`), `file_edits.did_save`
and `file_edits.did_sync` are no longer read or written. Once confirmed unused
and the change is fully deployed, drop both columns.

## STEP 0 — Confirm UNUSED (the gate)
Full-repo grep (TS, SQL, Python, sprocs, migrations, all file types) for
`did_save` / `did_sync` (and camelCase `didSave`/`didSync`):

```
did_save:
  database/tables/file_edits.pg:5                 (schema DDL — a definition)
  .../migrations/20190801120109_..._add.sql:2     (the OLD add migration — history)
  apps/prairielearn/src/lib/db-types.ts:926       (Zod FileEditSchema — a definition)
did_sync:
  database/tables/file_edits.pg:6                 (schema DDL — a definition)
  .../migrations/20190801120109_..._add.sql:5     (the OLD add migration — history)
  apps/prairielearn/src/lib/db-types.ts:927       (Zod FileEditSchema — a definition)
camelCase didSave/didSync: NONE
```

Every hit is a **column/type definition or an old migration** — there is **no
SELECT/INSERT/UPDATE that names the columns, and no property access** anywhere.

Proof from history that #8680 retired all usage — `git show 37ec9d87c` removed:
- `did_save` / `did_sync` from the `select_file_edit` query,
- the `fileEdit.didSave` / `fileEdit.didSync` assignments,
- the `update_did_save` / `update_did_sync` SQL blocks and their `queryAsync` calls.

Runtime confirmation in the current tree: the only live SQL on the table
(`instructorFileEditor.sql`) `INSERT`s 6 columns (neither dropped column),
`UPDATE`s only `deleted_at` / `job_sequence_id`, and `SELECT fe.*` reads the row
but no caller touches `.did_save`/`.did_sync`. The sync layer never references
`file_edits` at all. `editors.ts` (the runtime consumer) references neither the
columns nor `FileEditSchema`.

**Gate result: CONFIRMED UNUSED → proceed to drop.**

## Plan (smallest idiomatic change — mirrors prior column-drop PR #14383)
1. **Migration** `apps/prairielearn/src/migrations/20260607153243_file_edits__did_save__did_sync__drop.sql`
   — `ALTER TABLE file_edits DROP COLUMN IF EXISTS did_save, DROP COLUMN IF EXISTS did_sync;`
   (timestamp after the newest `20260528170326`; name mirrors the symmetric
   `..._add.sql` and the recent `__drop.sql` idiom; `IF EXISTS` matches recent drops).
2. **Schema source of truth** — remove the two column lines from
   `database/tables/file_edits.pg`.
3. **Zod type** — remove the two lines from `FileEditSchema` in
   `apps/prairielearn/src/lib/db-types.ts` (single source of truth: no type may
   name a dropped column).

## Acceptance (RED on base → GREEN with fix)
`apps/prairielearn/src/migrations/20260607153243_file_edits__did_save__did_sync__drop.test.ts`
uses PL's own `helperDb.testMigration` idiom: `beforeMigration` asserts both
columns **exist**, `afterMigration` asserts both are **gone**.
- **RED on base** (migration `.sql` absent): `afterMigration` fails —
  `expected true to be false` — columns persist.
- **GREEN with migration**: passes.

The two existing schema-consistency tests are the no-regression backstop (they
run all migrations against a fresh DB, then diff live schema ⇄ `database/*.pg` ⇄
Zod): `database.test.ts` ("should match the database described in /database") and
`db-types.test.ts` ("matches Zod schema keys"). Both must stay green.

## Why no Playwright/trace ring
There is no runtime behavior to reproduce — the columns have zero readers/writers,
and a column drop has no UI surface. The acceptance layer is PL's migration-test
harness + schema-consistency tests, not the browser. (Ring-0 "suspect" is purely
the schema definition trio above.)
