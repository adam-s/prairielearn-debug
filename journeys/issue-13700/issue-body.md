### Details

**Upstream issue:** [`PrairieLearn/PrairieLearn#13700`](https://github.com/PrairieLearn/PrairieLearn/issues/13700)

**Summary:** A soft-deleted course instance that still has `share_source_publicly = true` can be copied through the public course-instance copy route, because the route selects the source course instance with `selectOptionalCourseInstanceById`, which (unlike its sibling selectors) does not filter on `deleted_at`.

**Affected area:** instructor → copy a publicly-shared course instance (`copy_public_course_instance`).

**Steps to reproduce:**
1. In any course, mark a course instance `share_source_publicly = true`, then delete it (soft delete — sets `deleted_at`).
2. As an instructor of any other course, POST to `/pl/course/:course_id/copy_public_course_instance` with `course_instance_id` set to the deleted instance's id (this is the request the "Copy course instance" button issues).
3. The copy is accepted and a file transfer is initiated for the deleted course instance; the follow-up file-transfer page then 500s (`Incorrect rowCount: 0`) because `select_course_instance_by_short_name` — which *does* filter `deleted_at` — finds no row.

**PrairieLearn URL (if applicable):** `/pl/course/:course_id/copy_public_course_instance`

**Expected:** A soft-deleted course instance is not copyable; the route returns 404 (the same way the public *question* copy path rejects deleted questions — its query requires `q.deleted_at IS NULL`).

**Actual:** The deleted course instance is returned by `selectOptionalCourseInstanceById`, the `share_source_publicly` guard passes, and the copy proceeds — ending in a 500 on the file-transfer page.

**Root cause (the inconsistency the issue names):** model selectors don't uniformly consider `deleted_at`. `select_course_instance_by_short_name` / `_by_enrollment_code` / `_by_uuid` filter `deleted_at IS NULL`; `select_course_instance_by_id` does not. That raw-by-id behavior is intentional for callers that must read a soft-deleted row (the admin institution course-instance page, sync), so the right fix is at the one consumer that should reject deleted rows but doesn't.

**Scope:** This addresses the one concrete, reproducible case. A uniform audit of every model helper is a worthwhile follow-up but is deliberately out of scope here to keep the change small and safe.

**Environment:** reproduced on `master` (base `e21c3f14`) · persona: instructor · backend (no UI surface).
