# issue-14697: Assessment-unavailable (student) message shown on instructor pages

Source: https://github.com/PrairieLearn/PrairieLearn/issues/14697 (+ related #14834)

## Problem
On an instructor assessment route, when the assessment is missing/deleted or access is
denied, PrairieLearn renders the student-facing "Assessment unavailable" page ("this
assessment's configuration does not allow you to access it right now... intended behavior
based on the current time"). That's misleading for staff — it should be a standard error.

## Reproduce (smallest equivalent of "delete + back button")
1. As an instructor, open an instructor assessment URL whose assessment doesn't exist /
   is deleted, e.g. `/pl/course_instance/1/instructor/assessment/99999999/settings`.
2. `selectAndAuthzAssessment` finds no row → renders the student `AccessDenied` page.

## Expected vs Actual
- Expected: a standard error (404 not-found / 403) on instructor routes.
- Actual: the student "Assessment unavailable" access-rules page.

## Root cause
`apps/prairielearn/src/middlewares/selectAndAuthzAssessment.ts` renders the student
`AccessDenied` (navContext type='student', time-based wording) for BOTH student and
instructor routes. Ring-0 suspect: that middleware (+ `selectAndAuthzAssessment.html.ts`).

## Fix
On instructor (course-staff) context (`authz_data.has_course_instance_permission_view`):
throw a standard `HttpStatusError` (404 when the row is missing, 403 when unauthorized)
instead of the student page. Students keep the existing `AccessDenied` page.

Note: #14834 (cross-institution instructor jobSequence) is a *different* code path
(institution auth, security-adjacent) — recorded separately, not this fix.
