# Fix summary — issue #10269: Stop writing `NULL` to `questions.qid`

**Upstream:** https://github.com/PrairieLearn/PrairieLearn/issues/10269 (type: Task)
**Branch / commit:** `issue-10269` @ `c813f2bf9` (base `e21c3f143`)

## What & why
In local dev (`checkSharingOnSync = false`), an assessment that references a shared
question `@sharing-name/qid` whose producing course isn't synced locally resolves to
`question_id = null`. The `sync_assessments` sproc then inserts a placeholder `questions`
row to satisfy the `assessment_questions.question_id` FK, and previously hard-coded
`qid = NULL`. This blocked declaring `questions.qid` NOT NULL (#9681).

Fix: write the full shared reference (`@sharing-name/qid`) into `questions.qid` instead of
NULL — the approach agreed by maintainers in the #9681 thread.

## The change (3 files, +38/-4)
1. `apps/prairielearn/src/sync/fromDisk/assessments.ts` — add `qid: alternative.qid` to the
   per-question sproc params (always a defined string; same value already used as the
   resolution key at line 327).
2. `apps/prairielearn/src/sprocs/sync_assessments.sql` — placeholder INSERT writes
   `assessment_question->>'qid'` instead of `null`.
3. `apps/prairielearn/src/tests/sync/assessmentsSync.test.ts` — new regression test.

## Empirical verification (all in the live container, port 3012)
- **Acceptance RED→GREEN (in-container):**
  - base source → `assert.isNotNull(placeholderQuestion.qid)` fails: `expected null to not equal null`.
  - fixed source → passes; placeholder qid = `@some-sharing-course/someQuestion`.
- **Live app (both variants):** the placeholder `questions` row for `@missing-course/qFoo`:
  - base: `{ id:421, course_id:2, qid:null, live:true }`
  - fix:  `{ id:421, course_id:2, qid:"@missing-course/qFoo", live:true }`
- **Full sync suite:** 375 passed (11 files), incl. `questionsSync.test.ts` (the
  `sync_questions` consistency assertions) and the new test.
- **Broad sweep (maxWorkers=2):** Pass 1 (lib/models/pages/sync/sprocs) 96 files / 1870 tests,
  0 failures. Pass 2 (tests/ integration, minus heavy env-baseline files) 86 files /
  3593 tests passed; the 5 "failures" were all env-baseline (parallel DB contention
  `pltest_N being accessed by other users` + memory-cap worker teardown `cannot stop an
  undefined server`) and each re-verified **GREEN in isolation** (questionsSync 44, enroll 31,
  groupRole 142, manualGrading 150, accessibility 1). Net: no failures absent on base.
- **Uncertainty #1 RESOLVED:** a re-sync with the shared question still missing does NOT trip
  the `sync_questions` "QIDs in DB but not on disk" assertion. A direct two-sync DB dump shows
  the placeholder lifecycle (old soft-deleted, fresh inserted) is **byte-for-byte identical to
  base** — only the qid value changes. Reason: `deactivate_unmatched_dest_rows` soft-deletes the
  placeholder before the `deleted_at IS NULL`-gated assertion runs, and the fresh placeholder is
  inserted by `sync_assessments` (which runs after `sync_questions`).
- **Red-team (siblings):** multiple distinct missing qids → distinct non-null placeholders (pass);
  **same** missing qid referenced twice + re-synced → no assertion fires (`RESYNC_THREW_ASSERTION:
  false`); all-local resolved assessment unaffected (ELSE branch, pass); reuse-on-re-add (pass).

## Rendered surface — no visible change (proven, not assumed)
The placeholder is **excluded** from the instructor "Questions" list because
`models/questions.sql` INNER-JOINs `topics` on `top.id = q.topic_id` and the placeholder's
`topic_id` is NULL. Confirmed live: `/pl/course/:id/course_admin/questions` is **pixel-identical**
before/after (both show the list without the placeholder; a page-text check for the reference
returned `false` on both branches). This corrects the prep's premise that the placeholder shows
in that list. Screenshots (identical) hosted on the fork evidence branch.

## Scope (deliberately out)
No migration / no schema change. Declaring `questions.qid` NOT NULL is the separate follow-up
#9681 (which also needs a cleanup migration for pre-existing NULL rows in prod). The three
defensive `qid IS NOT NULL` filters are left in place — harmless now, provably redundant once
#9681 lands.
