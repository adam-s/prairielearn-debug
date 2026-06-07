# issue-12579: Exam scores incorrectly visible in a CBTF setting

Source: https://github.com/PrairieLearn/PrairieLearn/issues/12579
Related merged PR (modern path only): https://github.com/PrairieLearn/PrairieLearn/pull/15137

## Problem
A student finishes a PrairieTest (CBTF) exam and the reservation is ended, but
PrairieLearn keeps them in `mode: Exam` for a ~30-minute grace period. During
that window no `allowAccess` rule matches, the assessment falls back to default
authz, and the **closed exam's score is shown to the student even though every
rule sets `showClosedAssessmentScore: false`.**

## Reproduce
Course exam with this `allowAccess` (from the maintainer's diagnosis in the issue):
```json
"allowAccess": [
  { "credit": 100, "mode": "Exam", "examUuid": "<uuid>",
    "showClosedAssessment": false, "showClosedAssessmentScore": false },
  { "active": false,
    "showClosedAssessment": false, "showClosedAssessmentScore": false }
]
```
1. Student checks in, takes the exam under a PrairieTest reservation (Exam mode).
2. Student clicks "finish" → assessment instance closes (`open = false`).
3. The reservation's `access_end` passes (proctor/student ends it), but `date`
   is still within `access_end + 30 min` → mode stays `Exam` (grace period).
4. Student opens the closed assessment instance / gradebook.

## Expected vs Actual
- Expected: score hidden (every applicable rule says `showClosedAssessmentScore: false`).
- Actual: score is visible (points / score bar rendered on the closed-assessment page).

## Root-cause hypothesis
SQL (legacy access-control path). In the grace period the student is in Exam
mode but has no active reservation, so:
- the `examUuid` rule fails (`date NOT BETWEEN access_start AND access_end`), and
- the `active:false` (no-examUuid) rule is rejected because Exam mode forbids
  non-PrairieTest rules.

No rule matches, so `check_assessment_access` hits its "no access rules found"
fallback, which **defaults `show_closed_assessment_score := TRUE`** (and
`show_closed_assessment := TRUE`). That default — meant for "no rules at all" —
fires for a *denied* student and leaks the score.

Ring-0 suspect file: `apps/prairielearn/src/sprocs/check_assessment_access.sql`
(the `IF active_access_rule_id IS NULL THEN ... show_closed_assessment_score = TRUE`
fallback block, ~L87-98).

Consumers of the flag (where the leak surfaces):
- `apps/prairielearn/src/middlewares/studentAssessmentAccess.ts` (403 closed page
  → `showClosedScore`).
- `apps/prairielearn/src/pages/studentAssessmentInstance/*` (score bar / points).
- `apps/prairielearn/src/pages/studentGradebook/*`, `studentAssessments/*`.

## Relation to PR #15137 (merged 2026-06-02)
#15137 fixed the **modern** access-control path (`assessment.modern_access_control
= true`): `resolver.ts` now returns `afterCompleteVisibility: HIDDEN` for the
Exam-mode no-PT-match (grace-period) branch — see the `#12579` comment at
`resolver.ts:456`. The **legacy** SQL path (every course without
`modern_access_control`, i.e. the current default) was NOT touched and still
leaks. This journey fixes the legacy path to match.

## Reproduction layers
1. SQL slice (root cause): `tests/sprocs/check_assessment_access.test.ts` —
   drive `check_assessment_access` directly with the issue's rule pair + a
   grace-window date; assert `show_closed_assessment_score`. RED on base.
2. Rendered surface (visual): boot the stack, stage the grace period, screenshot
   the leaked score on the student's closed-assessment 403 page.
