# Add NOT NULL constraints to `questions` display/grading flags

Tracks one slice of the umbrella chore **[#7320 — Add more NOT NULL constraints to DB schema](https://github.com/PrairieLearn/PrairieLearn/issues/7320)**.

## Scope

Add `NOT NULL` to three boolean flag columns on the `questions` table that have a column DEFAULT and are never meant to be NULL:

- `questions.partial_credit` (`DEFAULT true`)
- `questions.show_correct_answer` (`DEFAULT true`)
- `questions.single_variant` (`DEFAULT false`)

These fall squarely under the second bullet of #7320 ("columns where we have a DEFAULT value and where we never want NULL").

## Why these are safe (never NULL in practice)

- **Two writers, both non-null-safe.** `sprocs/sync_questions.sql` is the real writer: on INSERT the flags fall to their column DEFAULTs; on UPDATE the sync code always supplies a concrete boolean. `sprocs/sync_assessments.sql` has a second, local-dev-only dummy `INSERT INTO questions` (for a shared question missing during sync, guarded by `check_sharing_on_sync`); it inserts only 4 columns, so the flags fall to their DEFAULTs too — never NULL.
- **Schema defaults guarantee non-null input.** `info.json` is Zod-parsed before sync; `schemas/infoQuestion.ts` declares `singleVariant.default(false)` and `showCorrectAnswer.default(true)`, and the sync TS computes `partial_credit` with an explicit if/else (never null).
- **Existing rows already backfilled.** `single_variant` (2017) and `show_correct_answer` (2022) were added with a plain non-volatile DEFAULT (all rows backfilled at add-time). `partial_credit`'s 2017 backfill keyed off `type`, which could in principle have left a NULL for a `type IS NULL` row — so the migration prepends a guarded backfill from the always-present `grading_method` for old/self-hosted DB safety (0 rows on a clean DB; see the PR).
- **Empirically confirmed:** the production scan posted in #7320 reports **0 NULLs** across all 216,579 `questions` rows for all three columns.

## Implementation

Mirror PrairieLearn's established zero-downtime two-deploy idiom (as used for `course_instances.short_name` and the `*.number` columns):

1. Migration A: a guarded `partial_credit` backfill, then `ADD CONSTRAINT <col>_not_null CHECK (<col> IS NOT NULL) NOT VALID` per column (instant, no scan; enforces new writes).
2. Migration B (separate deploy): `VALIDATE CONSTRAINT` → `SET NOT NULL` → `DROP CONSTRAINT` per column (non-blocking validation under `SHARE UPDATE EXCLUSIVE`; cheap promotion).

Update `database/tables/questions.pg` and `lib/db-types.ts` (`QuestionSchema` — drop `.nullable()` on the three fields) in lockstep, and the `minimalStaffQuestion` fixture in `lib/client/safe-db-types.test.ts`.

## Acceptance

- `database.test.ts` + `db-types.test.ts` (schema/Zod consistency) green.
- `safe-db-types.test.ts` green with the updated fixture.
- Question-sync tests green (questions created/updated never have a NULL flag).
- `make lint-sql-migrations` green; `tsgo` clean.
- Validate step measured non-blocking on a representative-size table.

---
*Filed on a fork as part of working the upstream chore. Original issue: https://github.com/PrairieLearn/PrairieLearn/issues/7320*
