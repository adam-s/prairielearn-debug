# issue-13700: Model functions don't uniformly consider `deleted_at`

Source: https://github.com/PrairieLearn/PrairieLearn/issues/13700

## Problem
`selectCourseInstanceById` / `selectOptionalCourseInstanceById` (`-- BLOCK select_course_instance_by_id`)
fetch a course instance by primary key **without** `deleted_at IS NULL`, while the sibling
selectors (`_by_short_name`, `_by_enrollment_code`, `_by_uuid`) all filter it. That raw fetch is
correct for callers that legitimately need a soft-deleted row (admin billing page, sync), but the
public course-instance **copy** handler consumes it without re-checking `deleted_at`, so a
soft-deleted course instance that still has `share_source_publicly = true` remains copyable by any
instructor. The directly-parallel public-**question** copy path does filter `deleted_at` — the
course-instance copy path diverges.

## Scope (tight, per instructions)
ONE concrete case: `pages/instructorCopyPublicCourseInstance/instructorCopyPublicCourseInstance.ts`.
It calls `selectOptionalCourseInstanceById(course_instance_id)` then guards only on
`share_source_publicly` (`if (!fromCourseInstance?.share_source_publicly) → 404`). It never checks
`deleted_at`, so a deleted-but-public course instance passes the guard and the copy proceeds.
The broad "uniform audit of every model function" is explicitly out of scope (tracked follow-up) so
the fix stays smallest-sufficient. We deliberately do NOT change `select_course_instance_by_id`
itself — admin (`administratorInstitutionCourseInstance` GET) and `syncFromDisk` rely on it returning
soft-deleted rows.

## Reproduce
1. Seed: take exampleCourse's course instance, set `share_source_publicly = true` AND
   `deleted_at = now()` (soft-deleted but still flagged public).
2. As an instructor of any course, POST to
   `/pl/course/<dest_course_id>/copy_public_course_instance` with `course_instance_id` = the
   deleted instance's id.
3. Observe: the handler fetches the deleted row (selector doesn't filter `deleted_at`), the
   `share_source_publicly` guard passes, and a file transfer / copy is initiated for a deleted
   course instance.

## Expected vs Actual
- Expected: a soft-deleted course instance is not copyable — handler returns 404
  (mirroring `instructorCopyPublicQuestion`, whose `select_question` filters `q.deleted_at IS NULL`).
- Actual: the deleted instance is returned by `selectOptionalCourseInstanceById` and the copy
  proceeds (no 404).

## Root-cause hypothesis
Consumer of a deliberately deleted-agnostic model function omits the `deleted_at` re-check that its
sibling copy path performs. SQL/data-layer + page-handler.
Ring-0 suspect file(s):
- `apps/prairielearn/src/pages/instructorCopyPublicCourseInstance/instructorCopyPublicCourseInstance.ts` (the guard)
- `apps/prairielearn/src/models/course-instances.{ts,sql}` (`select_course_instance_by_id` — the deleted-agnostic selector)

## Issue body
```
### Details

Some model functions consider deleted at when doing selects (`select_course_instance_by_short_name` and others do not, like `select_course_instance_by_id`). We should pick one behavior or clarify what scenario causes this difference.
```
