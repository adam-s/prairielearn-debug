# Fix summary — issue-14556

**Upstream:** [PrairieLearn/PrairieLearn#14556](https://github.com/PrairieLearn/PrairieLearn/issues/14556) (OPEN, no PR — solved clean, no double-up)

## Root cause (one sentence)
The sync sharing validation (`validateAssessmentSharedQuestions` in
`apps/prairielearn/src/sync/fromDisk/assessments.ts`) only verifies that a publicly-shared
assessment's cross-course (`@`) imported questions are *reachable* to the importing course (via a
sharing set OR a public share), never that they are themselves *publicly* shared — so a public
assessment importing a sharing-set-only question syncs without error yet 404s for every public
viewer (the public question page requires `share_publicly OR share_source_publicly`,
`publicQuestionPreview.ts:28`).

The same-course equivalent IS validated (`checkInvalidSharedAssessments`, `course-db.ts:1963`),
but that function filters to `qid in courseData.questions` — cross-course `@` references are never
in that map, so they slip through unchecked. The cross-course case can only be validated in the
DB-side sync (`validateAssessmentSharedQuestions`), which already runs the query that knows each
imported question's sharing status.

## Fix (smallest sufficient)
Two files:
1. `apps/prairielearn/src/sync/fromDisk/assessments.sql` — `get_imported_questions` now also
   projects `q.share_publicly` and `q.share_source_publicly` (both UNION branches). Pure
   SELECT-list addition; columns come from the `questions` rows already scanned/joined.
2. `apps/prairielearn/src/sync/fromDisk/assessments.ts` — `validateAssessmentSharedQuestions`
   builds a `publicImportedQids` set (questions with `share_publicly || share_source_publicly`),
   and for each assessment with `shareSourcePublicly: true`, adds the existing error
   `'Assessment is publicly shared but contains questions which are not publicly shared'` when any
   present-but-non-public `@` import is referenced.

Reuses the **identical** error message the same-course check emits → one consistent message for the
user regardless of where the non-public question lives (single source of truth for the message).
Definition of "public" matches the public-question authz exactly (`share_publicly OR
share_source_publicly`), so the validation and the runtime access check agree.

## Empirical before/after (sync-validation layer — no UI surface)
Regression test in `apps/prairielearn/src/tests/questionSharing.test.ts`
(describe: "Test publicly sharing an assessment that imports questions from another course"),
run in the warm container via `run-pl-tests.sh`:

- **RED on base:** "Fail to sync a public assessment importing a question shared only via a sharing
  set" → `AssertionError: expected null to not equal null` (no `sync_errors` produced). 57 other
  tests pass. (`/tmp/prairielearn-debug/issue-14556/logs/red-on-base.log`)
- **GREEN with fix:** all 58 pass — the public+sharing-set-only case now yields the sharing error;
  public+public-question still syncs clean; non-public+sharing-set-only still syncs clean.
  (`/tmp/prairielearn-debug/issue-14556/logs/green-with-fix.log`)

## Red-team (siblings in the same class) — all hold
- Public assessment + **publicly shared** cross-course question → no error (test passes).
- **Non-public** assessment + sharing-set-only cross-course question → no error (test passes).
- Public assessment + **same-course** non-public question → still handled by
  `checkInvalidSharedAssessments`; my check only inspects `@` imports → no double-error, no regression.
- Public assessment + **missing** `@` question → excluded from the publicness check
  (`!missingQids.has(qid)`), so only the existing "course/question does not exist" error fires.
- `shareSourcePublicly`-only question (source public, not fully public) imported into a public
  assessment → accepted (matches public-question authz).

## Neighbors (triage: all green, no regressions)
- `questionSharing.test.ts` — 58/58 pass (was 57/58 + my RED).
- `sync/assessmentsSync.test.ts` — 168/168 pass.
- `sync/courseDb.test.ts` — 8/8 pass.

## SQL performance audit
Projection-only change (two columns from already-scanned `questions` rows; no WHERE/JOIN/GROUP BY/
new table). `EXPLAIN` confirms the plan is structurally identical: branch 1 already `Seq Scan`s
`questions q`; branch 2 still uses `questions_course_id_publicly_shared_idx` (whose predicate
already includes both columns). No new scan, no lost index, no N+1, no row multiplication.

## Blast radius
- `get_imported_questions` SQL: single consumer (`assessments.ts:784`); result parsed only by the
  Zod schema I extended; return shape (`sharedQuestionPreferences`) unchanged.
- `validateAssessmentSharedQuestions`: single non-test consumer (`syncFromDisk.ts:181`); return
  type unchanged; only added `infofile.addError` side-effects gated by `config.checkSharingOnSync`
  (same gate as the existing missing-QID error).

## Note on the issue's second paragraph (copy/editor path)
The issue also mentions the course-instance copy path assuming shared-assessment questions are
same-course (`editors.ts:861-875`). That is a **separate** symptom; the smallest sufficient fix for
the reported sync-validation gap is the sync change above. Blocking invalid public assessments at
sync prevents that bad state from being created in the first place. The copy-path hardening is
called out in the PR as out-of-scope/follow-up rather than bundled in.

## GENERALIZE
Candidate captured in the final reflection (see RETURN).
