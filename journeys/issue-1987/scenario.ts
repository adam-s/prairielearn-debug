// issue-1987 — reproduced at the SYNC layer, not the browser.
//
// This is a sync-correctness / DB-state issue: "deleting a question does not remove
// it from assessments" → does sync flag the now-missing reference, or silently keep a
// dangling one? The smallest layer that exhibits this is PrairieLearn's own sync
// engine driven directly (no browser needed — the harness rule is to reproduce at the
// smallest layer that shows the bug). The empirical reproduction therefore lives in a
// vitest sync test in PL's own idiom, run inside the warm container:
//
//   apps/prairielearn/src/tests/sync/assessmentsSync.test.ts
//     › 'records an error when a referenced question is deleted, and recovers when the
//        reference is removed'
//
// Run it:
//   PL_HOST_PORT=3013 ./scripts/run-pl-tests.sh --issue 1987 \
//     apps/prairielearn/src/tests/sync/assessmentsSync.test.ts
//
// Outcome (current upstream master, e21c3f14): ALREADY RESOLVED.
//   - Deleting a referenced question records a clear per-assessment sync error
//     ("The following questions do not exist in this course: <qid>") instead of the
//     silent dangling reference the 2020 issue reported.
//   - The leftover assessment_questions row is a transient, benign artifact that
//     self-heals on the next sync once the dead reference is removed from the JSON.
//   - Proven red↔green by toggling the resolving line in sync/course-db.ts
//     (`if (missingQids.size > 0) { errors.push(...) }`): GREEN with it, RED without.
//
// Full DB-state lifecycle trace + red/green + red-team output:
//   /tmp/prairielearn-debug/issue-1987/logs/empirical-evidence.txt
//
// A browser scenario is intentionally omitted: nothing is being changed/fixed, so
// there is no rendered before/after to capture. Per the harness, DB before/after is
// the evidence for a sync/logic issue. (The instructor-facing surface is the standard
// "Sync errors" panel on the course "Sync" page, which renders assessments.sync_errors
// verbatim — i.e. it already shows the recorded error.)

export {};
