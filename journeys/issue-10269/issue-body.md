# Stop writing `NULL` to `questions.qid`

**Upstream issue:** [`PrairieLearn/PrairieLearn#10269`](https://github.com/PrairieLearn/PrairieLearn/issues/10269) (type: Task)

**Summary:** During course sync in local dev, when an assessment references a shared question whose producing course is not present locally, the sync code inserts a placeholder row into the `questions` table with `qid = NULL`. This should never happen, and it blocks declaring `questions.qid` NOT NULL (#9681).

**Affected area:** Course sync — the `sync_assessments` sproc (the local-dev placeholder for missing shared questions).

**Steps to reproduce:**
1. In local dev (default config, `checkSharingOnSync = false`), create a course with an assessment that references a shared question by `@sharing-name/qid`, where the producing `sharing-name` course is **not** synced locally.
2. Sync the course (it succeeds — this path is intentionally tolerant in local dev).
3. Inspect the `questions` table: a placeholder row has been inserted for the importing course with `qid = NULL`.

**Expected:** The placeholder row should store a non-NULL `qid` (the full shared reference, e.g. `@sharing-name/qid`). `questions.qid` should never be NULL.

**Actual:** The placeholder row is inserted with `qid = NULL` (`apps/prairielearn/src/sprocs/sync_assessments.sql`, the `question_id IS NULL` branch). This is the documented blocker for adding the `questions.qid` NOT NULL constraint (#9681), and previously leaked NULL qids into the instructor question-settings QID list (worked around in #10027).

**Environment:** Reproduced on current `master` (`e21c3f14`) · local dev only (production never hits this path — `check_sharing_on_sync = true` raises instead of inserting a placeholder).
