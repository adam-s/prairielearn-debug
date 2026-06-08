### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#9205`](https://github.com/PrairieLearn/PrairieLearn/issues/9205)

**Summary:** The `submissions.regradable` column is dead schema — it has had no readers or writers since #9223
(`Stop reads/writes for submissions.regradable`, merged `4158b0dc0`) — and should be dropped, as the issue
requests.

**Affected area:** Database schema (`submissions` table) + its Zod type (`SubmissionSchema`). No user-facing
surface.

**Background:** The column was added in #4406 to support a per-question/per-student regrading feature (#4646),
which was never completed. As a maintainer noted on the issue, *"its purpose has been superseded by the
manual/auto points split."* #9223 then removed every read and write: it dropped `s.regradable` from the
submission `SELECT` (`question-render.sql`), removed the `regradable` argument from the save/insert path
(`grading.ts`, `question-testing.js`), and deleted the `IN regradable boolean` param + INSERT column from the
`submissions_insert` sproc and the `SET regradable = TRUE` UPDATE from the
`variants_select_submission_for_grading` sproc. The column has been carried as dead weight ever since. (It was
later re-listed in `SubmissionSchema` by #12404, "Ensure all schemas list all columns in db-types" — a
definition-only entry to keep the Zod schema matching the live DB, not a consumer.)

**Confirm-unused (the gate from the issue):** a full-repo grep for `regradable` (and camelCase
`isRegradable`/`Regradable`) across TS, SQL, Python, sprocs and migrations returns **only definition sites** —
the column DDL in `database/tables/submissions.pg`, the original 2021 ADD migration, and the Zod `SubmissionSchema`
in `apps/prairielearn/src/lib/db-types.ts`. There is no `SELECT` / `INSERT` / `UPDATE` that names the column and
no property access (`.regradable`) anywhere. The live write path (`grading.ts` → `insert_submission`) inserts 14
unrelated columns; every read goes through `SELECT *` / `SELECT s.*` / `to_jsonb(s.*)` and never reads the field;
the one column-explicit submission SELECT (`select_basic_submissions`) does not list it.

**Expected:** The unused column is dropped via a migration, and the schema source of truth (`submissions.pg`) and
the Zod type stay consistent with the live database.

**Actual (before this change):** The column still exists in `submissions`, in `submissions.pg`, and in
`SubmissionSchema`, despite having no consumers.

**Environment:** Reproduced on `origin/master` @ `e21c3f14`. No persona / browser — schema-level change verified
via PrairieLearn's own migration + schema-consistency tests.
