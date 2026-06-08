# issue-10269: Stop writing `NULL` to `questions.qid`

Source: https://github.com/PrairieLearn/PrairieLearn/issues/10269 (type: Task)

## Problem
During course sync in **local dev** (`checkSharingOnSync = false`), an assessment that
references a shared question `@sharing-name/qid` whose producing course is **not present
locally** causes the `sync_assessments` sproc to insert a placeholder `questions` row with
**`qid = NULL`**. This blocks declaring `questions.qid` NOT NULL (#9681).

## Reproduce
1. Local dev, default config (`checkSharingOnSync = false`).
2. A course with an assessment whose zone references `{ "id": "@missing-course/qFoo" }`,
   where `missing-course` is not synced locally.
3. Sync the course (succeeds — this path is intentionally tolerant in local dev).
4. Inspect `questions`: a placeholder row exists for the importing course with `qid = NULL`.

## Expected vs Actual
- Expected: placeholder row stores a non-NULL qid — the full reference `@missing-course/qFoo`.
- Actual: placeholder row inserted with `qid = NULL`.

## Root-cause hypothesis  → CONFIRMED empirically
Layer: **SQL sproc** (sync), fed by a TS sync-params omission.
- Ring-0 suspect: `apps/prairielearn/src/sprocs/sync_assessments.sql` — the
  `(assessment_question->>'question_id')::bigint IS NULL` branch hard-codes `qid = NULL`
  in the placeholder `INSERT INTO questions`.
- The QID string was never carried into the sproc params, so the branch had nothing but
  NULL to write. `apps/prairielearn/src/sync/fromDisk/assessments.ts` builds the per-question
  params (`question_id` resolves to `undefined` → JSON null for a missing shared question)
  but omitted the raw `qid`.

## Fix (verified RED→GREEN in-container)
1. `assessments.ts`: add `qid: alternative.qid` to the per-question sproc params
   (`alternative.qid` is always a defined string — the same key used for resolution).
2. `sync_assessments.sql`: write `assessment_question->>'qid'` instead of `null`.

## Empirical findings (Docker, port 3012, container pl-issue-10269)
- **RED on base:** new test `assert.isNotNull(placeholderQuestion.qid)` →
  `expected null to not equal null`.
- **GREEN with fix:** placeholder qid = `@some-sharing-course/someQuestion`.
- **Uncertainty #1 RESOLVED:** a re-sync with the shared question still missing does **NOT**
  trip the `sync_questions` "QIDs in DB but not on disk" assertion. Direct DB dump across two
  syncs shows the placeholder lifecycle (old soft-deleted, fresh inserted) is **byte-for-byte
  identical to base** — only the qid value changes (NULL → `@…`). The `deactivate_unmatched_dest_rows`
  CTE soft-deletes the placeholder before the `deleted_at IS NULL`-gated assertion runs, and the
  fresh placeholder is inserted by `sync_assessments` (which runs *after* `sync_questions`).
- **Rendered surface:** the placeholder row is **excluded from the instructor "Questions" list**
  on both base and fix, because `models/questions.sql` INNER-JOINs `topics` on
  `top.id = q.topic_id` and the placeholder's `topic_id` is NULL. See screenshots/ for the
  live page (identical before/after — the diff has no visible rendered change). The prep's
  premise that the placeholder shows in that list was corrected by this empirical check.
