### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#2491`](https://github.com/PrairieLearn/PrairieLearn/issues/2491)

**Summary:** For a password-protected, time-limited exam (assessment) whose
access rule sets `showClosedAssessment: false`, the flag was ignored once the
assessment instance closed — the student saw the assessment content instead of
the "assessment closed" page.

**Affected area:** student → assessment instance access control
(`studentAssessmentAccess` middleware), for assessments with both a `password`
and `showClosedAssessment: false`.

**Steps to reproduce:**
1. Create an `Exam` with an access rule that has `password`, `timeLimitMin`, and
   `showClosedAssessment: false`.
2. As a student, enter the password and start the exam.
3. Let the time limit expire so the instance auto-closes.
4. Re-open the assessment instance URL.

**PrairieLearn URL (if applicable):**
`/pl/course_instance/:id/assessment_instance/:id`

**Expected:** the standard "Assessment is closed and is no longer available"
page (HTTP 403); the assessment content is hidden.

**Actual (historically):** HTTP 200 with the full assessment content shown — the
`showClosedAssessment` flag had no effect for password-protected assessments.

**Environment:** reproduced against a reconstruction of the historical buggy
ordering (PR #2208, where `showClosedAssessment` was first added); verified fixed
on current `origin/master`. Persona: student.

---

### Status: appears already resolved on current `master`

On current `master`, `apps/prairielearn/src/middlewares/studentAssessmentAccess.ts`
checks `showClosedAssessment` **before** the password gate, and only runs the
password check when `assessment_instance.open` is true. So a closed,
password-protected assessment is now handled by the closed-assessment branch and
the flag is honored. The original ordering bug was fixed by later refactors
(notably PR #5367).

This report ships a regression test that locks the behavior in: it is RED on the
historical buggy ordering and GREEN on `master`. See the linked PR.
