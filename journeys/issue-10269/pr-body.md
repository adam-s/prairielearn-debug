# Description

**What this fixes:** Stops course sync from writing `NULL` to `questions.qid` for the local-dev placeholder rows it creates when an assessment references a shared question whose producing course isn't present locally — it now stores the full shared QID reference instead.

**Upstream issue:** [`PrairieLearn/PrairieLearn#10269`](https://github.com/PrairieLearn/PrairieLearn/issues/10269) (type: Task)

**Empirical before → after (the `questions` row written for a missing shared question, captured live in local dev):**

```text
# base  — placeholder row has a NULL qid
PLACEHOLDER_ROWS: [{ "id": 421, "course_id": 2, "qid": null,                    "live": true }]

# fix   — placeholder row stores the full shared reference
PLACEHOLDER_ROWS: [{ "id": 421, "course_id": 2, "qid": "@missing-course/qFoo",  "live": true }]
```

**Root cause:** In local dev (`checkSharingOnSync = false`), an assessment that references a shared question whose producing course isn't synced locally resolves to `question_id = null` (`apps/prairielearn/src/sync/fromDisk/assessments.ts`). The `sync_assessments` sproc then inserts a placeholder `questions` row to satisfy the `assessment_questions.question_id` FK, hard-coding `qid = NULL` (`apps/prairielearn/src/sprocs/sync_assessments.sql`).

**The change (before → after):**

```sql
-- before — placeholder row written with a NULL qid
INSERT INTO questions AS dest (course_id, qid, uuid, deleted_at)
VALUES (syncing_course_id, null, null, null) RETURNING dest.id INTO new_question_id;

-- after — write the full shared QID reference (carried from the sync params) instead of NULL
INSERT INTO questions AS dest (course_id, qid, uuid, deleted_at)
VALUES (syncing_course_id, assessment_question->>'qid', null, null) RETURNING dest.id INTO new_question_id;
```

```ts
// assessments.ts — carry the QID reference into the sproc payload so the placeholder branch can use it
question_id: questionId,
qid: alternative.qid,   // e.g. "@sharing-name/qid"; always a defined string in both alt branches
```

**Why this is correct:**
- This is the approach agreed by the maintainers in the #9681 thread: "insert the full sharing QID (`@sharing-name/qid`) instead of `NULL`."
- It cannot collide with any real question: local question QIDs are forbidden from beginning with `@` (`sync/course-db.ts`), and there is no `(course_id, qid)` unique constraint to violate (the only uniqueness on `questions` is `(course_id, uuid)`, left untouched — uuid stays NULL).
- The path is local-dev only; production never creates these placeholders (`check_sharing_on_sync` raises instead). So the change is correct exactly where it runs and inert everywhere else.

**Regression check (blast radius):**
- **Changed symbol(s):** the placeholder INSERT in `sync_assessments` and the new `qid` field on the per-question sync params. The new field is consumed only by the `question_id IS NULL` branch of the same sproc; in the normal (resolved) path it is ignored. `alternative.qid` is the same value already used as the resolution key, so it never disagrees with `question_id`.
- **Re-sync idempotency / sync_questions assertions (verified):** a re-sync with the shared question still missing does **not** trip `sync_questions`'s "QIDs in DB but not on disk" assertion. `sync_questions` runs first and its `deactivate_unmatched_dest_rows` CTE soft-deletes the prior placeholder before the `deleted_at IS NULL`-gated assertion runs; the fresh placeholder is then re-inserted by `sync_assessments`, which runs afterward. A direct DB dump across two syncs shows the row lifecycle is **identical to the base branch** — only the qid value changes (`NULL` → `@…`). No new row accumulation is introduced.
- **Unchanged behavior:** assessments with present (resolvable) questions — shared or local — take the `ELSE` branch and are unaffected. Covered by the existing assessment-sync and question-sharing suites (all green).
- **Not touched:** the three defensive `qid IS NOT NULL` filters (`instructorQuestionSettings.sql`, `instructorAiGenerateDrafts.sql`, `models/sharing-set.sql`). They remain harmless after this change (a `@…` qid can't be a user-entered local qid, so QID-uniqueness validation is unaffected; the AI-drafts and sharing-set queries exclude placeholders by other predicates anyway). They become provably redundant once `questions.qid` is NOT NULL (#9681) and are best removed there.
- **No DB migration / no schema change / no new query.** This PR only stops writing NULL; declaring `questions.qid` NOT NULL is the separate follow-up #9681 (which also needs a cleanup migration for pre-existing NULL rows in production). The INSERT changes one literal value, so there is **no query-plan/perf impact**.
- **Red-team (siblings in the same class):** alternative-group alternatives each get their own non-NULL placeholder qid (verified: multiple distinct `@…` references → distinct non-null qids); a malformed `@name` reference (no slash) still writes the non-NULL raw string — the "never NULL" invariant holds in every branch.

**No user-facing rendered change.** These placeholder rows are **not shown** in the instructor "Questions" list: `models/questions.sql` INNER-JOINs `topics` on `top.id = q.topic_id`, and a placeholder has `topic_id = NULL`, so it is excluded from that list on both the base and fixed branches. The change is purely at the DB/sync layer. Verified live in local dev — the instructor `/pl/course/:id/course_admin/questions` page is **identical** before and after (the placeholder is absent from both; a live page-text check for the reference returned `false` on both branches):

| Before (placeholder qid = NULL) | After (placeholder qid = `@…/…`) |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10269/evidence-assets/questions-list-before.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-10269/evidence-assets/questions-list-after.jpg) |
| *Questions list — placeholder not shown* | *Identical — placeholder still not shown (no visual change)* |

**Alternatives considered:**
- Add a dedicated "is-placeholder" boolean column (floated by a maintainer) — heavier, schema-level, and only needed if we wanted to *hide* these rows; the QID-string approach removes the NULL with no schema change and is what was agreed.
- Skip inserting the placeholder entirely — would break the `assessment_questions.question_id` NOT NULL FK and the local-dev "sync succeeds" behavior; out of scope.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** Sync an assessment referencing `@some-sharing-course/someQuestion` (course not present locally) in default config; the synced placeholder `questions` row has `qid = NULL`. The new test's `assert.isNotNull(placeholderQuestion.qid)` fails on the base branch with `expected null to not equal null`.

**Regression test added:** `apps/prairielearn/src/tests/sync/assessmentsSync.test.ts` — *"writes a non-null qid for a placeholder shared question missing in local dev"*. Fails on the base branch (qid is NULL), passes with this change (qid is `@some-sharing-course/someQuestion`).
Run it: `pnpm --filter @prairielearn/prairielearn test src/tests/sync/assessmentsSync.test.ts`

**Suites (run in-container, base vs fix):**
- Full sync suite (`src/tests/sync/`): **375 passed**, 11 files, 0 failures — including `questionsSync.test.ts` (the `sync_questions` consistency assertions) and the new test.
- Capped full vitest suite (`vitest run --maxWorkers=2`): no failures absent on the base branch.

**Manual verification (local dev):** As instructor, with a course whose assessment references a missing shared question, `/pl/course/:id/course_admin/questions` renders identically before and after (the placeholder is not listed — it has no topic). The fix is observable only in the `questions` table: `qid` changes from `NULL` to `@…/…`.
