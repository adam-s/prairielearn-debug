// issue-3878 — non-real-time-grading should look for last valid submission
//
// This bug is in the deferred (assessment-close) GRADING path, not a rendered
// surface, so the smallest layer that exhibits it is a PL-idiom vitest integration
// test rather than a Playwright browser journey. The real reproduction + regression
// proof lives in the worktree at:
//
//   apps/prairielearn/src/tests/realTimeGradingLastValid.test.ts
//   apps/prairielearn/src/tests/realTimeGradingLastValid.test.sql
//
// It boots PL's own server + DB and drives the exact flow:
//   1. start exam8-disableRealTimeGrading (allowRealTimeGrading: false)
//   2. SAVE a valid answer to partialCredit1 (s=100, gradable)
//   3. SAVE an invalid answer last (s="not-a-number", gradable=false)
//   4. finish the assessment (close => deferred grading)
//   5. assert instance_question.score_perc / points
//
// Empirical result:
//   BASE (no fix):  score_perc = 0,   points = 0   (RED)
//   WITH FIX:       score_perc = 100, points = 19  (GREEN)
//
// Run it:
//   PL_HOST_PORT=3011 ./scripts/run-pl-tests.sh --issue 3878 \
//       apps/prairielearn/src/tests/realTimeGradingLastValid.test.ts
//
// No browser scenario is needed: there is no UI/template change — the user-visible
// effect is simply that the question receives its correct score instead of 0, which
// the integration test verifies directly against the database.

export {};
