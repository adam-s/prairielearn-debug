# issue-2334: showClosedAssessment missing on instructorAssessmentAccess page

Source: https://github.com/PrairieLearn/PrairieLearn/issues/2334 (open, no PR; created 2020-04-01 by mwest1066)

## Problem
The instructor **Access** tab for an assessment renders a table of the assessment's
access rules (Mode / UIDs / Start date / End date / Active / Credit / Time limit /
Password / PrairieTest). That table has **no column for `showClosedAssessment`** (nor
`showClosedAssessmentScore`). So when staff configure a rule with
`"showClosedAssessment": false` (hide a closed exam's contents from students), the
Access page gives no indication the setting is in effect — they have to read the raw
`infoAssessment.json`.

## Reproduce
1. Course with an assessment whose `allowAccess` includes a rule with
   `"showClosedAssessment": false` (and/or `"showClosedAssessmentScore": false`).
   - exampleCourse: `SectionA / exam / activeAccessRestriction` (rule 2 sets `showClosedAssessment: false`).
   - testCourse: `Sp15 / exam11-activeAccessRestriction` (sets both flags false).
2. As instructor, open `/pl/course_instance/1/instructor/assessment/<id>/access`.
3. Inspect the access-rules table.

## Expected vs Actual
- **Expected:** a column showing the closed-assessment visibility for each rule, like
  the sibling boolean columns (Active) — so staff can see the setting without opening JSON.
- **Actual:** no such column. The flags are invisible in the UI even though the data is
  loaded (the query pulls the whole row).

## Root-cause hypothesis
Pure **rendering omission** in the legacy access-rules table (server-rendered HTML).
The SQL (`-- BLOCK assessment_access_rules`) does `SELECT TO_JSONB(aar) AS rule`, so the
whole `assessment_access_rules` row — including `show_closed_assessment` and
`show_closed_assessment_score` (both `boolean not null default true`) — is already on
`access_rule.rule`. The table template just never emits a cell for them.

Ring-0 suspect file: `apps/prairielearn/src/pages/instructorAssessmentAccess/instructorAssessmentAccess.html.tsx`
(function `InstructorAssessmentAccess`, the `<thead>`/`<tbody>` of the access-rules table, ~lines 113–209).

Note: a separate, newer React path `InstructorAssessmentAccessNew` exists, gated behind the
`enhanced-access-control` feature flag + `modern_access_control`. The default path for
courses today is the legacy table above — that is where the bug lives and where users hit it.

## Part I check (already resolved?)
No. `git log --all -S "show_closed_assessment"` / `-S "Show closed"` scoped to the access
page's `*.html.tsx` returns **nothing** — the legacy table has *never* rendered these flags.
Bug is current on base `e21c3f143`.

## Layer / smallest sufficient
Visual + route-render. Browser before/after screenshots (required — UI change) on
exampleCourse; route regression test via `helperServer` + `fetchCheerio` on testCourse
`exam11-activeAccessRestriction`.
