# issue-1987: Deleting a question does not remove it from assessments

Source: https://github.com/PrairieLearn/PrairieLearn/issues/1987 (OPEN, filed 2020-01-19)

## Problem
Reported (2020): renaming a question's QID fixes the assessments that reference it,
but **deleting** a question left the referencing assessments "unchanged, so they will
not sync correctly" — i.e. a dangling question reference that produced no clear,
per-assessment error.

## Reproduce (the reported flow)
1. Course has question `Q` and an assessment `A` whose zone references `Q` by `id`.
2. Sync the course → `A` syncs cleanly; an `assessment_questions` row links `A`→`Q`.
3. Delete `Q`'s directory from the course (so `Q` is gone from disk).
4. Sync again.
5. Observe what `A` does: does sync flag the now-missing reference, or silently keep
   the stale link?

## Expected vs Actual
- **Expected:** sync surfaces a clear, per-assessment error naming the missing QID,
  and the dangling `assessment_questions` link is soft-deleted — the assessment does
  not silently keep referencing a question that no longer exists.
- **Actual (2020, as reported):** assessment left unchanged; the reference dangled and
  the assessment "would not sync correctly."

## Maintainer status (read FIRST — Part I)
The two maintainer comments on the issue (2020-01-19) re-classified it:
- @tbretl: *"This was by design — the behavior is consistent with what is described in
  the modal dialog. Making 'delete' mean 'delete all' seems like a reasonable choice
  going forward — this might be a good example of something that should be tagged an
  'enhancement' and not a 'bug'."*
- @mwest1066: *"Fair enough, I changed 'bug' to 'enhancement'."*

So the *web-UI* "delete all assessments too" convenience is an explicit **enhancement**,
not a bug. The **sync-correctness** half of the report — "they will not sync correctly"
(a *silent dangling reference*) — is the part the harness can verify empirically and is
what this journey targets.

## Root-cause hypothesis (and why it is likely ALREADY RESOLVED)
This is a **SYNC** issue. The reference resolution lives where assessment question QIDs
are validated against the questions found on disk.

- Ring-0 suspect file: `apps/prairielearn/src/sync/course-db.ts` —
  `checkAndRecordQid` / `missingQids` (a referenced local QID not present in the on-disk
  `questions` map is collected into `missingQids`, and `if (missingQids.size > 0)` adds
  the assessment error *"The following questions do not exist in this course: …"*).
- Ring-1: `apps/prairielearn/src/sync/fromDisk/assessments.ts` —
  `getParamsForAssessment` returns `null` when the infofile `hasErrors`, so an assessment
  with a missing-QID error is not written with question params.
- Ring-1 (SQL): `apps/prairielearn/src/sprocs/sync_assessments.sql` — assessments with
  errors are skipped in the question-processing loop (`WHERE errors IS NULL OR errors = ''`),
  their `sync_errors` column is set, and their `assessment_questions` get soft-deleted.

**Hypothesis:** on current master, deleting a referenced question now makes the deleted
QID land in `missingQids`, which records a per-assessment sync error and soft-deletes the
dangling `assessment_questions` row — i.e. the reported *silent dangling reference* no
longer occurs. `git log -S "do not exist in this course"` points at **PR #1640
"Syncing rewrite, part 2" (2020-08-18)**, ~7 months *after* this issue was filed — the
sync-engine rewrite that introduced per-assessment error collection.

## Plan: already-resolved path (Part I)
Prove resolution **empirically** with a red↔green test at the sync layer:
- GREEN on current master: a vitest sync test seeds `Q`+`A`, syncs, deletes `Q`,
  re-syncs, and asserts `A.sync_errors` matches the missing-QID error AND the
  `assessment_questions` link is soft-deleted (`deleted_at` set).
- RED with the resolving logic toggled off in the worktree (disable the
  `if (missingQids.size > 0)` error push) — the test fails, pinning the exact mechanism.
Then file a fork "Appears resolved on master" close-suggestion issue (no PR), with the
upstream link and the red↔green proof, and explicitly separate the still-open
*enhancement* (web-UI "delete all references") from the resolved *sync-correctness* bug.

Ring-0 suspect file(s) for trace injection: `apps/prairielearn/src/sync/course-db.ts`
(`checkAndRecordQid` / `missingQids`).

## Issue body
```
Reported by @daviddalpiaz

Renaming a question's QID fixes all the assessments that reference it. However, deleting a question leaves the assessments unchanged, so they will not sync correctly.
```
