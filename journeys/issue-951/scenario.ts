// issue-951 — Re-adding assessment questions does not re-create alternative groups
//
// This is a SYNC bug (course JSON -> DB), not a browser-render bug. The student
// overview "missing questions" symptom is purely downstream of the DB state the sync
// produces, so the smallest sufficient reproduction layer is PL's OWN sync code
// (`syncCourseData` -> `sync_assessments` sproc) driven directly against Postgres —
// no Playwright needed. The warm container (pl-issue-951) provides Postgres/Redis.
//
// The reproduction + regression + red/green proof all live in PL's vitest:
//
//   apps/prairielearn/src/tests/sync/assessmentsSync.test.ts
//     it('re-creates an alternative group when its questions are removed and added again')
//
// Run it via the harness (warm container):
//   PL_HOST_PORT=3011 ./scripts/run-pl-tests.sh --issue 951 \
//     --cmd "vitest run apps/prairielearn/src/tests/sync/assessmentsSync.test.ts \
//            -t 're-creates an alternative group' --hookTimeout=120000" --workdir .
//
// EMPIRICAL RESULT (current master, base e21c3f14): GREEN — the alternative group is
// re-created and the re-added questions are LIVE and re-linked. See the captured
// DB-state timeline in /tmp/prairielearn-debug/issue-951/db-evidence.md.
//
// PRE-FIX PROOF (Part I): toggling OFF the resolving reconciliation in the sproc
//   (assessment_questions ON CONFLICT DO UPDATE: `deleted_at = EXCLUDED.deleted_at`
//    and `alternative_group_id = EXCLUDED.alternative_group_id`)
// makes the test go RED (0 live alt-group questions after re-add == "missing on the
// overview"); restoring them returns it to GREEN.
//
// Conclusion: ALREADY RESOLVED by "Syncing rewrite" (#1581, 78df114cf, 2019-07-12),
// which postdates the 2017 issue. Deliverable: a fork close-suggestion issue + this
// regression test. No browser scenario is applicable.

export {};
</content>
