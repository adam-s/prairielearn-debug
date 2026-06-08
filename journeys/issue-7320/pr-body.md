# Add NOT NULL constraints to `questions` display/grading flags

Addresses one slice of the umbrella chore **[#7320 — Add more NOT NULL constraints to DB schema](https://github.com/PrairieLearn/PrairieLearn/issues/7320)**.

Adds `NOT NULL` to three `questions` boolean flags that have a column DEFAULT and are never meant to be NULL: `partial_credit`, `show_correct_answer`, `single_variant`. These match the issue's "DEFAULT value, never want NULL" category, and the production scan posted in #7320 reports **0 NULLs** across all 216,579 rows for each.

## Change

Two migrations, mirroring PrairieLearn's existing zero-downtime NOT NULL idiom (cf. `course_instances__short_name__nonnull_constraint_{add,validate}` and the `*__number__nonnull_constraint_*` set):

**A — `20260607000001_..._nonnull_constraint_add.sql`** (instant, no scan, enforces new writes):
```sql
-- defensive backfill (see "Why it's correct" — old/self-hosted DB safety; 0 rows on a clean DB)
UPDATE questions
SET partial_credit = (grading_method = 'Internal')
WHERE partial_credit IS NULL;

ALTER TABLE questions
ADD CONSTRAINT questions_partial_credit_not_null CHECK (partial_credit IS NOT NULL) NOT VALID;
-- ...same for show_correct_answer, single_variant
```

**B — `20260607000002_..._nonnull_constraint_validate.sql`** (separate deploy; non-blocking validate, cheap promote, drop redundant CHECK):
```sql
ALTER TABLE questions VALIDATE CONSTRAINT questions_partial_credit_not_null;
ALTER TABLE questions ALTER COLUMN partial_credit SET NOT NULL;
ALTER TABLE questions DROP CONSTRAINT questions_partial_credit_not_null;
-- ...same for show_correct_answer, single_variant
```

Schema artifacts updated in lockstep:

`database/tables/questions.pg`
```diff
-    partial_credit: boolean default true
+    partial_credit: boolean not null default true
-    show_correct_answer: boolean default true
-    single_variant: boolean default false
+    show_correct_answer: boolean not null default true
+    single_variant: boolean not null default false
```

`apps/prairielearn/src/lib/db-types.ts` (`QuestionSchema`)
```diff
-  partial_credit: z.boolean().nullable(),
+  partial_credit: z.boolean(),
-  show_correct_answer: z.boolean().nullable(),
-  single_variant: z.boolean().nullable(),
+  show_correct_answer: z.boolean(),
+  single_variant: z.boolean(),
```

## Why it's correct

These columns are written by exactly two sprocs, both non-null-safe:
- **`sprocs/sync_questions.sql`** (the real writer). On INSERT it inserts only `(course_id, qid, uuid, deleted_at)` → the three flags fall to their column DEFAULTs (`true`/`true`/`false`). The first-pass UPDATE writes a concrete boolean for each (the `info.json` is Zod-parsed first, and `schemas/infoQuestion.ts` defaults `singleVariant`→`false` and `showCorrectAnswer`→`true`, while the sync TS computes `partial_credit` via an explicit if/else). The error-pass UPDATE doesn't touch them, so they keep their non-null defaults.
- **`sprocs/sync_assessments.sql`** has a second `INSERT INTO questions` (a local-dev-only dummy insert for a shared question missing during sync, guarded by `check_sharing_on_sync` and documented "should never be reached in production"). It also inserts only `(course_id, qid, uuid, deleted_at)`, so the three flags fall to their DEFAULTs — never NULL.

**Existing rows.** `single_variant` (2017) and `show_correct_answer` (2022) were added with a plain non-volatile DEFAULT, so every existing row was backfilled at add-time. `partial_credit` (2017) was added `DEFAULT true` then set with `(type = 'Freeform')`; a row that had `type IS NULL` at that moment would have been left NULL. The production scan shows 0 such rows survive, but to make a third party's `VALIDATE` safe on an old/self-hosted database, **Phase A prepends a guarded backfill** that rewrites any straggler from the always-present (NOT NULL) `grading_method` column. This mirrors the backfill-before-NOT-NULL precedent used for `tags.description` (`20250210225102`); it affects **0 rows on a clean database**. `VALIDATE CONSTRAINT` is also a hard safety net — if any NULL somehow remained it errors out rather than corrupting data.

## Blast radius

- `db-types.ts QuestionSchema` → `safe-db-types.ts` `StaffQuestionSchema` (branded passthrough). `Student`/`Public` question schemas `.pick()` only `{id, title, qid, share_source_publicly}`, so they're unaffected by tightening these three.
- All app consumers read these flags in plain truthy/falsy contexts (`question-render.ts`, `freeform.ts`, `calculation-worker.ts`) — no `?? default` fallback to remove; tightening `boolean | null` → `boolean` can't break them.
- **Neighbor test updated** (intent preserved): `lib/client/safe-db-types.test.ts` `minimalStaffQuestion` fixture had `partial_credit/show_correct_answer/single_variant: null`; now `true/true/false`, consistent with the other already-non-nullable booleans in that fixture (`draft: false`, `share_publicly: false`). `page-context.test.ts` already used real booleans.

## Tests (all run in a warm container on this branch)

- `apps/prairielearn/src/tests/database.test.ts` — **2 passed**. Builds a DB from all migrations and diffs the live schema against `database/tables/*.pg`; confirms the `.pg` lockstep.
- `apps/prairielearn/src/lib/db-types.test.ts` — **1 passed** (Zod↔DB consistency).
- `apps/prairielearn/src/lib/client/safe-db-types.test.ts` — **32 passed** with the updated fixture.
- `apps/prairielearn/src/tests/sync/questionsSync.test.ts` — **44 passed**; `initialSync.test.ts` — **3 passed**. Question sync exercises both the INSERT (flags → defaults) and UPDATE (flags → concrete booleans) write paths against the new NOT NULL columns; no question is created/updated with a NULL flag.
- `make lint-sql-migrations` (squawk) — **0 issues** (the two-phase `CHECK ... NOT VALID` / `VALIDATE` idiom is exactly what the migration linter wants; a bare `SET NOT NULL` would be rejected).
- `tsgo` typecheck — clean.
- The migrated schema was independently regenerated with `pg-describe` against the migrated DB and is **byte-identical** to the committed `database/tables/questions.pg`.

## Performance (schema change — measured)

The two-phase idiom avoids a blocking validation scan. Measured on a representative-scale 216,000-row table (production is ~216k rows for `questions`):

| Step | Lock | Time |
|---|---|---|
| Phase A `ADD CONSTRAINT ... NOT VALID` ×3 | brief `ACCESS EXCLUSIVE` (metadata only, no scan) | ~6 / 2 / 1 ms |
| Phase B `VALIDATE CONSTRAINT` ×3 (full table scan each) | **`SHARE UPDATE EXCLUSIVE`** (does **not** block reads or normal writes) | ~7 / 9 / 17 ms |
| Phase B `SET NOT NULL` ×3 | metadata only (validated CHECK already proves it on PG12+; no re-scan) | ~3 / 0.4 / 0.25 ms |
| `DROP CONSTRAINT` ×3 | — | ~6 / 3 / 1 ms |

The `VALIDATE` lock mode was confirmed via `pg_locks` mid-transaction: `ShareUpdateExclusiveLock`, granted — so the validation scan is non-blocking. A CHECK / NOT NULL constraint adds **zero** read-path cost: `EXPLAIN (ANALYZE, BUFFERS)` on a representative read is an unchanged index scan (no plan or buffer delta). The guarded backfill was verified by injecting 216 NULL `partial_credit` rows on the scratch table and confirming the `UPDATE ... WHERE partial_credit IS NULL` cleared all of them (~16 ms) so the subsequent `VALIDATE` succeeds; on a clean DB it is a 0-row no-op.

## Screenshots

N/A — no user-facing rendered surface changes (DB constraint + type tightening only).

---
*Proposed on a fork as part of working the upstream chore. Original issue: https://github.com/PrairieLearn/PrairieLearn/issues/7320*

🤖 Generated with [Claude Code](https://claude.com/claude-code)
