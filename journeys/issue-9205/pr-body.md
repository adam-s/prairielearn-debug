# Description

**What this fixes:** Drops the `submissions.regradable` column — dead schema with no readers or writers since
#9223 — plus its matching schema/type definitions.

**Upstream issue:** [`PrairieLearn/PrairieLearn#9205`](https://github.com/PrairieLearn/PrairieLearn/issues/9205)

**Confirm-unused (the gate from the issue):** a full-repo grep for `regradable` (and camelCase
`isRegradable`/`Regradable`) across TS, SQL, Python, sprocs and migrations returns **only definition sites** — the
column DDL in `database/tables/submissions.pg`, the 2021 ADD migration, and the Zod `SubmissionSchema` in
`apps/prairielearn/src/lib/db-types.ts`. No `SELECT` / `INSERT` / `UPDATE` names the column and nothing reads
`.regradable`. `git show 4158b0dc0` (#9223) shows it removed every consumer: `s.regradable` left the submission
`SELECT`, the `regradable` arg left the save/insert path, and the `regradable` param/INSERT-column + the
`SET regradable = TRUE` UPDATE left both sprocs. In the current tree the live write path (`grading.ts` →
`insert_submission`) inserts 14 columns (not `regradable`), every read goes through `SELECT *` / `SELECT s.*` /
`to_jsonb(s.*)`, and the one column-explicit submission `SELECT` (`select_basic_submissions`) does not list it.
(The field was later re-listed in `SubmissionSchema` by #12404 to keep the Zod schema matching the live DB — a
definition, not a consumer.)

Grep proof (worktree @ `e21c3f14`, all source types, excluding `node_modules`/`.git`/`dist`):

```
database/tables/submissions.pg:23:    regradable: boolean default false                 # schema DDL (definition)
apps/.../migrations/20210723075656_submissions__regradable__add.sql:2   ADD COLUMN ...  # history
apps/.../migrations/20210723075656_submissions__regradable__add.sql:6   regradable = .. # history (one-time backfill UPDATE)
apps/prairielearn/src/lib/db-types.ts:1608:  regradable: z.boolean().default(false),     # Zod (definition)
```

A targeted grep for `.regradable` / `['regradable']` / `regradable=` across `*.ts,*.js,*.py,*.mustache,*.html`
returns **only** the Zod definition line above — zero reads, zero writes.

**After this PR**, the same grep over source (`apps packages database`, `*.ts`/`*.sql`, excluding the historical
`__add.sql` and the new `__drop` files) returns **nothing** — every remaining `regradable` hit is in immutable
migration *history* (`20210723075656_…__add.sql`) or this PR's own drop migration + its test:

```
$ grep -rn regradable apps packages database --include='*.ts' --include='*.sql' \
    | grep -v '__add.sql' | grep -v '__drop'
(no output)
```

**The change:**

```sql
-- new migration: apps/prairielearn/src/migrations/20260607164500_submissions__regradable__drop.sql
ALTER TABLE submissions
DROP COLUMN IF EXISTS regradable;
```

```diff
# database/tables/submissions.pg
     raw_submitted_answer: jsonb
-    regradable: boolean default false
     score: double precision
```

```diff
# apps/prairielearn/src/lib/db-types.ts  (SubmissionSchema)
   raw_submitted_answer: z.record(z.string(), z.any()).nullable(),
-  regradable: z.boolean().default(false),
   score: z.number().nullable(),
```

**Why this is correct:**
- The column is provably unused (grep above; #9223 removed the last consumers), so dropping it changes no behavior.
  The column's `DEFAULT FALSE` is the only reason the current INSERT can omit it — nothing reads the value back.
- The migration mirrors the established `__drop` idiom and the prior **same-table** drop `20250711131327_submissions__grading_method__drop.sql` (a timestamped `ALTER TABLE submissions DROP COLUMN IF EXISTS …`), with the column removed from both `database/*.pg` and the Zod type so the schema keeps a single source of truth.
- `IF EXISTS` makes the migration idempotent and safe against any environment that already lacks the column.

**Regression check (blast radius):**
- **Changed symbols:** `submissions.regradable` (DB column) and the one `SubmissionSchema` key. Runtime consumers
  of `SubmissionSchema` traced — `lib/question-render.ts`, `lib/externalGrader.ts`, `ee/lib/ai-grading/ai-grading-util.ts`,
  `lib/grading.ts`, `lib/question-testing.ts` — each parses a submission row selected via `SELECT *` / `SELECT s.*`
  / `to_jsonb(s.*)` and **none reads `.regradable`**; Zod strips the (now-absent) column. The write path
  (`grading.ts` → `insert_submission`) never names the column. The trimmed Zod key has **no runtime consumer** —
  only `db-types.test.ts` validates the schema shape.
- **Unchanged behavior:** the full submission save → grade → render path, covered by `exam.test.ts`,
  `homework.test.ts`, `groupScoreAndSync.test.ts`, and the `lib/` suite.
- **Not touched:** the 2021 ADD migration (history) and every other `submissions` column.
- **Red-team (siblings in the same class):** no other `submissions` column is unused — the rest are all read or
  written by `insert_submission` / the submission SELECTs — so the drop does not generalize to a neighbor.

**Alternatives considered:**
- Leave the column in place — rejected: the issue explicitly asks to drop it once confirmed unused, and a
  maintainer confirmed its purpose was superseded by the manual/auto points split. Dead schema accrues confusion
  and migration drift.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — confirmed-unused,
  implemented, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Acceptance test added (RED → GREEN):**
`apps/prairielearn/src/migrations/20260607164500_submissions__regradable__drop.test.ts` — uses
`helperDb.testMigration`: `beforeMigration` asserts the column exists, `afterMigration` asserts it is gone.
- **RED on base** (drop statement neutered — the `.sql` reverted to a no-op `SELECT 1;`, the state on the base
  branch where nothing drops the column): `afterMigration` fails — `AssertionError: expected true to be false`.
  `testMigration` runs migrations *through* the new file by its filename timestamp, so the no-op `.sql` executes
  and the column persists. The `beforeMigration` half still passes, confirming the column is present on base.
- **GREEN with this change** (real `ALTER TABLE … DROP COLUMN`): `1 passed` (column present before, gone after).
- Run: `pnpm exec vitest run apps/prairielearn/src/migrations/20260607164500_submissions__regradable__drop.test.ts`

**Schema consistency (no-regression backstop):** `database.test.ts` ("should match the database described in
/database") and `db-types.test.ts` ("matches Zod schema keys") both pass (3 tests) — they run all migrations
against a fresh DB and diff the live schema against `database/*.pg` and the Zod types, so they validate the
migration + both edits end-to-end.

**Full suite:** to be run as part of a batched serialized sweep across fix branches (capped
`vitest run --maxWorkers=2`); the bar is no failures absent on the base branch. The change is a pure schema/type
drop of a provably-unused column with no runtime consumer, so the targeted acceptance + schema-consistency tests
above are the load-bearing proof; the known environment baseline (external-grader tests needing `docker.sock`,
memory-cap timeouts under a capped worker count) is pre-existing and unrelated.

**Migration applies cleanly:** recorded as applied on a fresh DB boot (the running app DB has the column dropped
after boot); idempotent (`DROP COLUMN IF EXISTS` → no error on re-run).

**Performance:** `DROP COLUMN` has **no query-plan impact** — Postgres marks the attribute dropped in the
catalog (no table rewrite); it adds no scan, drops no index, and changes no `WHERE`/`JOIN`/`ORDER`/`GROUP`.
Verified empirically with a before→after `EXPLAIN (ANALYZE, BUFFERS)` of two representative `submissions` reads
on identical 200,000-row synthetic data, in two states (column present vs dropped, `ANALYZE`d each time):

```
-- query A (full-row read + sort): SELECT * FROM submissions ORDER BY date DESC LIMIT 1000

BEFORE (regradable present):
  Limit  (cost=10249.42..10366.09 rows=1000 width=141) ... Buffers: shared hit=3923
    -> Gather Merge -> Sort (Sort Key: date DESC) -> Parallel Seq Scan on submissions

AFTER (regradable dropped):
  Limit  (cost=10249.42..10366.09 rows=1000 width=140) ... Buffers: shared hit=3923
    -> Gather Merge -> Sort (Sort Key: date DESC) -> Parallel Seq Scan on submissions

-- query B (indexed lookup): SELECT id,score,correct,graded_at FROM submissions WHERE variant_id=$1 ORDER BY date DESC

BEFORE: Sort -> Bitmap Heap Scan (Recheck: variant_id=$1) -> Bitmap Index Scan on submissions_variant_id_idx
        cost=153.93..154.03  Buffers: shared hit=45
AFTER : Sort -> Bitmap Heap Scan (Recheck: variant_id=$1) -> Bitmap Index Scan on submissions_variant_id_idx
        cost=153.93..154.03  Buffers: shared hit=45   (identical)
```

The plan is **byte-identical** before vs after for both queries — same nodes (Parallel Seq Scan / Bitmap Index
Scan), same cost estimates (`10249.42..10366.09`, `153.93..154.03`), same buffer counts (`shared hit=3923`,
`shared hit=45`). The only delta is the projected row `width` on query A (141 → 140 bytes, one fewer
boolean), which makes rows marginally *narrower* — never slower. The hot column-explicit read
(`select_basic_submissions`) does not reference `regradable` at all, so its plan cannot change.
