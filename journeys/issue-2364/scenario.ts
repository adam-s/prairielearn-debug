// issue-2364 — Don't use 1-hour idle timeout when computing duration of timed exams
//
// This bug is pure server-side SQL/logic with NO rendered surface, so the
// reproduction is NOT a Playwright browser journey. It is reproduced at the
// smallest sufficient layer in two ways (see fix-summary.md for the evidence):
//
// 1. A direct slice of the exact `total_gap` duration logic from
//    apps/prairielearn/src/lib/assessment.sql, run against the booted Postgres
//    with two activity events 90 minutes apart (one >1h gap):
//
//      WITH all_dates(date) AS (
//        VALUES (TIMESTAMPTZ '2024-01-01 10:00:00'),
//               (TIMESTAMPTZ '2024-01-01 11:30:00')
//      ),
//      all_gaps AS (SELECT date - lag(date) OVER (ORDER BY date) AS gap FROM all_dates)
//      SELECT COALESCE((SELECT sum(g.gap) FROM all_gaps g
//                       WHERE <type> != 'Homework' OR g.gap < '1 hour'::interval),
//                      '0 seconds'::interval);
//
//    Result: Exam => 01:30:00 (full gap counted, CORRECT);
//            Homework => 00:00:00 (idle gap dropped, intended).
//    Removing the `!= 'Homework'` exemption => Exam => 00:00:00 (the reported bug).
//
// 2. A full code-path regression test that drives the real
//    gradeAssessmentInstance({ close: true }) and asserts the stored
//    assessment_instances.duration:
//      apps/prairielearn/src/tests/examDurationIdleTimeout.test.ts (+ .test.sql)
//    Run via: ./scripts/run-pl-tests.sh --issue 2364 \
//             apps/prairielearn/src/tests/examDurationIdleTimeout.test.ts
//
// Conclusion: the issue is ALREADY RESOLVED on current master (the exam
// exemption has always been present). No browser scenario is applicable.

export {};
