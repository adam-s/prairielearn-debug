// issue-14556 — Publicly shared assessment doesn't validate cross-course shared questions.
//
// This bug lives in the SYNC sharing-validation layer (a pure backend code path),
// so the empirical reproduction is PL's OWN vitest test exercising the two-course
// sharing fixture — NOT a Playwright browser journey. There is no rendered surface
// the *fix* changes; the evidence is the sync result + assessment.sync_errors.
//
// Reproduce / verify (red on base, green with fix) via the harness test runner:
//
//   PL_HOST_PORT=3011 ./scripts/run-pl-tests.sh --issue 14556 \
//     apps/prairielearn/src/tests/questionSharing.test.ts \
//     --cmd "node_modules/.bin/vitest run -t 'importing' \
//            apps/prairielearn/src/tests/questionSharing.test.ts"
//
// The regression test added there
// ("Test publicly sharing an assessment that imports questions from another course"):
//   - FAILS on base: a public assessment importing a sharing-set-only cross-course
//     question syncs with NO sharing_error (the missing validation).
//   - PASSES with fix: that sync now yields
//     "Assessment is publicly shared but contains questions which are not publicly shared",
//     while a public assessment importing a publicly shared question still syncs clean,
//     and a NON-public assessment importing the sharing-set-only question still syncs clean.
//
// A Playwright scenario is intentionally omitted: the fix is backend-only sync
// validation with no user-visible markup/text change, so per the contribute contract
// the trace timeline + regression test are the proof (no before/after screenshots owed).

export {};
