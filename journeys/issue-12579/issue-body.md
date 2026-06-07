### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#12579`](https://github.com/PrairieLearn/PrairieLearn/issues/12579)

**Summary:** On the legacy access-control path, a student's exam score is shown on the gradebook during the post-reservation PrairieTest (CBTF) grace period even though every access rule sets `showClosedAssessmentScore: false`.

**Affected area:** student gradebook / assessment score visibility for a PrairieTest-gated exam, when the student is in Exam mode but has no active reservation (the ~30 min grace window after the reservation ends).

**Steps to reproduce:**
1. Configure an Exam assessment with a PrairieTest-gated `allowAccess` plus an `active: false` fallback, both with `showClosedAssessment: false` and `showClosedAssessmentScore: false` (the example from the upstream issue).
2. As a student, take and finish the exam under a PrairieTest reservation, then end the reservation.
3. Within ~30 minutes (still `mode: Exam`, no active reservation), open the student gradebook.

**PrairieLearn URL (if applicable):** `/pl/course_instance/:id/gradebook`

**Expected:** the score is hidden ("Score not shown"), because every applicable rule sets `showClosedAssessmentScore: false`.

**Actual:** the score (e.g. `87%` with the score bar) is shown to the student.

**Root cause:** in `apps/prairielearn/src/sprocs/check_assessment_access.sql`, when no access rule grants access the fallback defaults `show_closed_assessment` and `show_closed_assessment_score` to `TRUE`. In the grace period no rule matches (the PrairieTest rule has no active reservation; the `active: false` rule is rejected in Exam mode), so a *denied* student gets the score-visible defaults. The modern access-control path was already fixed for this case in [#15137](https://github.com/PrairieLearn/PrairieLearn/pull/15137); the legacy path was not.

**Environment:** reproduced on `master` (commit `e21c3f14`, which already contains #15137) · persona: student (effective course role None) in Exam mode · Chromium via the PrairieLearn debug harness.
