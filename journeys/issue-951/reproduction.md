# issue-951: Re-adding assessment questions does not re-create alternative groups

Source: https://github.com/PrairieLearn/PrairieLearn/issues/951
Filed 2017-12-16. OPEN. No comments, no cross-referenced PR (the only "951" PR matches are dependabot substring noise).

## Problem
A 2017 sync bug: an assessment zone containing an `alternativeGroup` (a question block with
`alternatives: [...]`), when its questions are removed from `infoAssessment.json` and re-synced,
then re-added and re-synced, fails to re-create the `alternative_groups` row / re-link the
re-added `assessment_questions` to it. Result: on the student assessment-instance overview, the
re-added questions render as **missing** because they lack their alternative group.

## Reproduce (issue's steps, distilled to the sync layer)
This is a pure disk-JSON -> DB sync bug. The browser overview is downstream of the DB state, so
the smallest sufficient layer is PL's own sync (`syncCourseData` -> `sync_assessments` sproc)
driven against a real Postgres (the warm container has one):
1. Seed an assessment with a zone whose single question block uses `alternatives: [...]`
   (this creates one `alternative_groups` row with `json_has_alternatives = true` and N
   `assessment_questions`, each with `number_in_alternative_group`).
2. Remove that question block from the zone; re-sync. Expect the alt group + its
   assessment_questions soft-deleted/gone.
3. Re-add the identical alternative-group block; re-sync.
4. Inspect the DB: is there a live `alternative_groups` row again, with `json_has_alternatives =
   true`, and are the re-added `assessment_questions` non-deleted and pointing at that
   `alternative_group_id` (correct `number_in_alternative_group`)?

## Expected vs Actual
- Expected (correct): step 4 shows the alternative group re-created and the re-added questions
  linked to it; the overview shows all questions.
- Actual (as reported in 2017): the alternative group is NOT re-created; re-added questions have a
  stale/null `alternative_group_id` and are hidden on the overview.

## Root-cause hypothesis
SQL sync sproc (`sync_assessments`). The 2017 mechanism: re-adding reconciled the
`assessment_questions` row (matched by `(question_id, assessment_id)`) but did **not** re-point its
`alternative_group_id` at the freshly-(re)created alternative group, and/or the alternative group
itself was not upserted on re-add.

**Strong prior: ALREADY RESOLVED.** Current `sync_assessments.sql` upserts alternative groups via
`ON CONFLICT (number, assessment_id) DO UPDATE` and upserts assessment_questions via
`ON CONFLICT (question_id, assessment_id) DO UPDATE` that explicitly sets
`alternative_group_id = EXCLUDED.alternative_group_id` AND `deleted_at = EXCLUDED.deleted_at`
(= NULL, un-soft-deleting). So a re-add now re-creates the group and re-links the questions by
construction. The repro almost certainly no longer occurs on current master -> take the Part I
already-resolved path: prove non-repro empirically, write a behavior test green on master, force it
red by toggling the resolving line in the worktree, file a fork close-suggestion issue (no PR).

Ring-0 suspect file(s) for trace injection / toggle:
- `apps/prairielearn/src/sprocs/sync_assessments.sql` (alt-group upsert L378-436; assessment_question
  upsert + `alternative_group_id`/`deleted_at` reconciliation L529-557; excess-alt-group delete L592-596).
- `apps/prairielearn/src/sync/fromDisk/assessments.ts` (`getParamsForAssessment` builds `alternativePools`).
- Behavior covered partially by existing test "reuses assessment questions when questions are removed
  and added again" (assessmentsSync.test.ts) — but that test uses plain questions, NOT an
  alternativeGroup, so #951's exact case (alt-group re-creation) is currently UNCOVERED.
</content>
</invoke>
