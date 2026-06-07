# Fix summary — issue #2491

**Title:** showClosedAssessment has no effect on password protected assessments
**Upstream:** https://github.com/PrairieLearn/PrairieLearn/issues/2491 (OPEN, 2020)

## Outcome: APPEARS ALREADY RESOLVED ON MASTER

The reported bug — a closed, password-protected exam ignoring
`showClosedAssessment` — no longer reproduces on current `origin/master`. The
fix shipped as a regression test + fixture (no runtime change), with empirical
RED-on-baseline / GREEN-on-master proof and real before/after screenshots.

## Root cause (historical)

`apps/prairielearn/src/middlewares/studentAssessmentAccess.ts`
(`checkStudentAssessmentAccess`). In PR #2208 (where `showClosedAssessment` was
introduced) the password gate ran **before** the `showClosedAssessment` check
and short-circuited a *closed*, password-protected instance to a separate page
**before** the flag was ever consulted. Fixed by later refactors (notably PR
#5367): on master, `showClosedAssessment` is checked first, and the password
gate runs only when `assessment_instance.open` is true.

## Empirical evidence

| Layer | Buggy baseline (reconstructed) | Current master |
| --- | --- | --- |
| HTTP status at closed instance | 200 (content shown) | 403 (closed page) |
| `[data-testid=assessment-closed-message]` | absent | present |
| Regression test (6 cases) | RED (3 fail) | GREEN (6 pass) |

- Test: `apps/prairielearn/src/tests/passwordShowClosedAssessment.test.ts`
- Screenshots: `/tmp/prairielearn-debug/issue-2491/screenshots/`
  - `01-before-closed-rendered.jpg` (content leaked) /
    `02-after-fix-closed-rendered.jpg` (closed page)

## Neighbors (no regression)

- `activeAccessRestriction.test.ts` — 56 passed
- `showClosedAssessmentScore.test.ts` — 65 passed

## Files added (proposed for upstream)

- `apps/prairielearn/src/tests/passwordShowClosedAssessment.test.ts`
- `testCourse/courseInstances/Sp15/assessments/exam6-passwordShowClosed/infoAssessment.json`

## SQL / query performance audit

None — no SQL/query changes (test + fixture only).

## Double-up check

No open upstream PR addresses #2491 (searched showClosedAssessment + 2491).
This is unique coverage.
