import { test } from '@playwright/test';

// issue-669 — "Incorrect assessment instance duration for Exam?"
//
// This bug lives entirely in the BACKEND duration computation
// (close_assessment_instance in apps/prairielearn/src/lib/assessment.sql): the
// reported value is a number derived from DB activity timestamps, with no
// rendered surface whose pixels are the bug. Per "smallest sufficient layer",
// it was reproduced and verified at the SQL/test layer, not the browser:
//
//   1. SQL slice  — journeys/issue-669/slice-duration.sql
//        crafts Exam/Homework instances with known event timelines and runs the
//        verbatim duration computation vs the true wall-clock span.
//   2. Regression test — apps/prairielearn/src/tests/examDurationNoDoubling.test.ts
//        drives the real gradeAssessmentInstance({ close: true }) path; GREEN on
//        master, RED when the recompute is toggled to re-create the #669 doubling.
//
// The DB/duration before↔after values are the evidence (there are no
// screenshots for a pure backend numeric computation). This file is retained so
// run-journey.sh has a scenario to execute; it intentionally does no browser work.

test('issue-669 is verified at the SQL/test layer (see slice-duration.sql + examDurationNoDoubling.test.ts)', async () => {
  test.info().annotations.push({
    type: 'note',
    description:
      'Backend duration bug — reproduced via SQL slice + vitest, not the browser. No rendered surface to screenshot.',
  });
});
