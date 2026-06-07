# Fix summary — issue #12579: exam scores visible in a CBTF setting

**Upstream issue:** https://github.com/PrairieLearn/PrairieLearn/issues/12579
**Related merged PR:** https://github.com/PrairieLearn/PrairieLearn/pull/15137 (fixed the modern path only)

## Problem (plain language)
A student takes a PrairieTest (CBTF) exam, clicks "finish", and the reservation
is ended. For ~30 minutes afterward PrairieLearn still treats them as being in
`mode: Exam` (the grace period). During that window the student's gradebook shows
the exam's **score** even though every access rule sets
`showClosedAssessmentScore: false`. Scores configured to be hidden leak.

## Root cause
Legacy SQL access-control path, `apps/prairielearn/src/sprocs/check_assessment_access.sql`.

In the grace period the student is in Exam mode but has no active reservation, so:
- the PrairieTest (`examUuid`) rule fails — the date is past the reservation's
  `access_end`, so `check_assessment_access_rule` finds no active reservation; and
- the `active: false` fallback rule (no mode, no `examUuid`) is rejected, because
  in Exam mode PrairieLearn disallows non-PrairieTest rules.

No rule matches, so `check_assessment_access` runs its "no access rule granted
access" fallback (the `IF active_access_rule_id IS NULL` block). That block
defaulted `show_closed_assessment := TRUE` and `show_closed_assessment_score :=
TRUE`. Those defaults — intended for the trivial "no allowAccess at all" case —
fire for a *denied* student and reveal the just-finished exam's score.

## What changed and why
`check_assessment_access.sql`: in the no-rule-matched fallback, default both
visibility flags to **FALSE** instead of TRUE.

```sql
-- before (leaks the score of a denied student)
show_closed_assessment = TRUE;
show_closed_assessment_score = TRUE;
-- after (a denied student sees no completed work)
show_closed_assessment = FALSE;
show_closed_assessment_score = FALSE;
```

A student who is **not authorized** should never see more than an authorizing
rule would have granted. This matches the modern access-control path, which
#15137 fixed to return `HIDDEN` (both flags false) for exactly this grace-period
state (`resolver.ts`, the `#12579` comment). Staff are unaffected: the staff
override later in the sproc explicitly sets both flags TRUE.

## Evidence (empirical before/after)

**SQL layer (regression test, `tests/sprocs/check_assessment_access.test.ts`):**
- `does not reveal the closed score when no rule matches`
  — RED on base (`show_closed_assessment_score` = true), GREEN with the fix.
- `denies access during the grace period` — passes both (access was always
  denied; only the visibility flag was wrong).
- `still shows the score to course staff during the grace period` — staff
  override preserved.

**Rendered layer (student gradebook, Exam-mode grace period):**
- Before: score bar renders, "87%" visible — `progressBars=1 shows87=true scoreNotShown=0`.
  Screenshot: `screenshots/before-01-gradebook-leak.jpg`.
- After: "Score not shown", no bar — `progressBars=0 shows87=false scoreNotShown=1`.
  Screenshot: `screenshots/after-01-gradebook-fixed.jpg`.

## Red-team (siblings in the same class)
- **Instructor / staff** viewing the same closed exam: still sees `87%` (staff
  override runs after the fallback) — verified in-browser and by a new test.
- **Active reservation** (student mid-exam, exam_uuid rule matches): score still
  shown — fallback doesn't fire.
- **Public mode** (not the exam grace period): the `active: false` rule *does*
  match and already sets `show_closed_assessment_score=false` — still hidden,
  unchanged by this fix.
- **`active: false` + dated rules (`activeAccessRestriction`):** an always-on
  catch-all rule (`1900..2100`) matches at any date, so the fallback never fires;
  all 47 neighbor tests pass.

## Neighbor tests (no regression)
`activeAccessRestriction.test.ts` (47), `showClosedAssessmentScore.test.ts` (9),
`showClosedAssessment.test.ts` (7), `sprocs/check_assessment_access.test.ts` (18)
— all pass.

## SQL perf audit
No plan impact: the change is two scalar variable assignments (`TRUE` → `FALSE`)
inside a PL/pgSQL `IF` block. No query, table, WHERE/JOIN/ORDER BY, or index is
touched.

## Relation to PR #15137
#15137 (merged 2026-06-02, "Fix access control override ordering and PrairieTest
visibility") fixed the **modern** access-control resolver for this grace-period
case and added a comment tying it to #12579. It did **not** touch the legacy SQL
path. The legacy path is still the default for assessments without
`modern_access_control`, so the leak remained for them. This fix closes the same
hole in the legacy path, bringing both paths to the same deny-by-default
visibility.

## Files changed
- `apps/prairielearn/src/sprocs/check_assessment_access.sql` (fix)
- `apps/prairielearn/src/tests/sprocs/check_assessment_access.test.ts` (regression test)
- `apps/prairielearn/src/tests/sprocs/check_assessment_access.test.sql` (fixtures)
