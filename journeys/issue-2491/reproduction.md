# issue-2491: showClosedAssessment has no effect on password protected assessments

Source: https://github.com/PrairieLearn/PrairieLearn/issues/2491 (OPEN, filed 2020-05-06)

## Problem
For a password-protected, time-limited exam configured with
`showClosedAssessment: false`, the flag was ignored once the instance closed
(e.g. the time limit expired): the student still saw the assessment instead of
the "assessment closed" page. The flag had no effect for password-protected
assessments.

## Reproduce
1. Create an Exam with an access rule that has `password`, `timeLimitMin`, and
   `showClosedAssessment: false`.
2. As a student, enter the password and start the exam.
3. Let the time limit expire (instance auto-closes).
4. Re-open the assessment instance.
- Expected: the standard "Assessment is closed and is no longer available" page.
- Actual (historically): the assessment content was shown (HTTP 200); the flag
  was never consulted.

## Expected vs Actual
- Expected: closed page (HTTP 403), content hidden — `showClosedAssessment`
  honored regardless of password protection.
- Actual (buggy baseline): HTTP 200, full assessment content visible.

## Root-cause hypothesis (CONFIRMED)
Layer: HTTP access-control middleware (Express).
Ring-0 suspect file: `apps/prairielearn/src/middlewares/studentAssessmentAccess.ts`
(`checkStudentAssessmentAccess`).

In the historical code (commit `b048e7341`, PR #2208 where `showClosedAssessment`
was introduced), the password gate ran **before** the `showClosedAssessment`
check, and for a password-protected assessment a *closed* instance was
short-circuited to a separate page **before** the `showClosedAssessment` check
could ever run. So a closed, password-protected assessment never consulted the
flag.

## Status: ALREADY RESOLVED ON MASTER
The ordering was fixed by later refactors (notably PR #5367,
"Password-protect assessment instance creation"). On current `origin/master`
the middleware checks `showClosedAssessment` FIRST and gates the password check
on `assessment_instance.open`, so a closed password-protected assessment is
handled by the closed-assessment branch and the flag is honored.

This journey takes the "appears resolved" fork-issue path: it ships an empirical
regression test that is RED on the buggy baseline and GREEN on master, plus
real before/after screenshots of the student-facing closed page.

## Empirical evidence
- Regression test `apps/prairielearn/src/tests/passwordShowClosedAssessment.test.ts`:
  - GREEN on master (6/6).
  - RED on the reconstructed buggy baseline (closed instance returns 200 +
    content instead of 403 + closed page).
- Screenshots (`/tmp/prairielearn-debug/issue-2491/screenshots/`):
  - `01-before-closed-rendered.jpg` — buggy: content leaked (Question 1, points).
  - `02-after-fix-closed-rendered.jpg` — master: "Assessment is closed and is no
    longer available."
