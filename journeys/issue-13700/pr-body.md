# Description

**What this fixes:** A soft-deleted course instance that is still flagged `share_source_publicly` can no longer be copied through the public course-instance copy route.

**Upstream issue:** [`PrairieLearn/PrairieLearn#13700`](https://github.com/PrairieLearn/PrairieLearn/issues/13700)

**Root cause:** Model selectors don't uniformly consider `deleted_at`. `select_course_instance_by_short_name`, `_by_enrollment_code`, and `_by_uuid` filter `deleted_at IS NULL`; `select_course_instance_by_id` does not. The public course-instance copy handler (`apps/prairielearn/src/pages/instructorCopyPublicCourseInstance/instructorCopyPublicCourseInstance.ts`) fetches the source instance with `selectOptionalCourseInstanceById` and then guards only on `share_source_publicly`, so a soft-deleted-but-still-public instance passes the guard. A file transfer is initiated for it and the follow-up file-transfer page then 500s (`Incorrect rowCount: 0` at `instructorFileTransfer.ts:96`, which uses the deleted-aware `select_course_instance_by_short_name`).

The directly parallel public **question** copy path already does the right thing: `instructorCopyPublicQuestion`'s `select_question` query requires `q.deleted_at IS NULL AND c.deleted_at IS NULL`. The course-instance path simply diverged from that established idiom.

**The change (before → after):**

```ts
// apps/prairielearn/src/pages/instructorCopyPublicCourseInstance/instructorCopyPublicCourseInstance.ts
const fromCourseInstance = await selectOptionalCourseInstanceById(course_instance_id);

// before — a soft-deleted instance with share_source_publicly set passes the guard:
if (!fromCourseInstance?.share_source_publicly) {
  throw new error.HttpStatusError(404, 'Not Found');
}

// after — also reject soft-deleted instances (mirrors the public-question copy path):
if (!fromCourseInstance?.share_source_publicly || fromCourseInstance.deleted_at !== null) {
  throw new error.HttpStatusError(404, 'Not Found');
}
```

**Why this is correct:**
- A deleted course instance is not a valid copy source — `share_source_publicly` describes whether content *may* be shared, not whether a deleted row should still be served. Rejecting it with 404 matches how the sibling public-question copy path treats deleted questions.
- The fix is placed at the consumer, not in `select_course_instance_by_id` itself, because that selector's deleted-agnostic behavior is relied on elsewhere (see blast radius). This keeps a single source of truth: the selector stays a raw by-id fetch; the public-copy route — like its question counterpart — is responsible for the `deleted_at` policy.

**Regression check (blast radius):**
- **Changed symbol:** only the guard in `instructorCopyPublicCourseInstance.ts`. `copyCourseInstanceBetweenCourses` has exactly one caller (this handler), so no other copy flow is affected.
- **`select_course_instance_by_id` / `selectOptionalCourseInstanceById` left unchanged** — deliberately, because other consumers need (or already handle) deleted rows:
  - `administratorInstitutionCourseInstance.ts` GET intentionally renders the billing page for a *deleted* course instance; its POST already guards `deleted_at != null`.
  - `trpc/course/questions.ts` already does its own `courseInstance.deleted_at !== null` check after the select.
  - `syncFromDisk.ts`, `submissions-upload.ts`, `models/enrollment.ts`, and the `admin_queries/*` callers operate on live instances in their flows.
  Changing the selector itself would have broken the admin GET page (404 on deleted instances) — so the consumer-level fix is the smallest safe one.
- **Unchanged behavior:** copying a *non-deleted* publicly-shared course instance still works — covered by the existing public-copy cases in `courseEditor.test.ts` (all green).
- **Red-team (siblings in the same class):** verified (a) a non-deleted public CI is still copyable (existing tests pass), (b) the deleted-CI request now returns 404 instead of initiating a transfer + 500, (c) the deleted-aware sibling selectors are unaffected.

**Scope / alternatives considered:**
- *Add `deleted_at IS NULL` to `select_course_instance_by_id`* — rejected: breaks legitimate consumers that must read deleted rows (admin billing page, sync). No SQL is changed by this PR, so there is no query-plan impact.
- *A uniform audit of every model helper for `deleted_at`* (the issue's broader observation) — worthwhile, but out of scope here to keep this change small and reviewable; best tracked as a follow-up.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness.

# Testing

**Reproduction (before the fix):** soft-delete a `share_source_publicly` course instance, then POST it to `copy_public_course_instance`. The data-layer asymmetry is direct — on the same soft-deleted row:

```
select_course_instance_by_id        → 1 row  (the deleted instance leaks through)
select_course_instance_by_short_name → 0 rows (correctly filtered by deleted_at)
```

The added regression test drives the full route and asserts the outcome:
- **On the base branch:** `AssertionError: expected 500 to equal 404` — the copy was accepted, a file transfer was initiated for the deleted instance, and the file-transfer page 500'd.
- **With this change:** the route returns **404** and the test passes.

**Regression test added:** `apps/prairielearn/src/tests/courseEditor.test.ts` → *"Copy a publicly-shared but soft-deleted course instance › returns 404 instead of copying the deleted course instance"*. Reuses the file's existing shared-course fixture, soft-deletes the shared course instance, and asserts a 404. Fails on base, passes with the fix.

**Neighbors:** the full `courseEditor.test.ts` suite passes — 141/141 with the fix (140/141 on base, the one failure being this new test).

**No open PR** addresses this upstream issue (checked the issue timeline and PR search), so there is no competing approach to compare against.

**Manual verification:** as an instructor, POSTing `course_instance_id` of a soft-deleted public course instance to `/pl/course/:course_id/copy_public_course_instance` now returns 404 instead of starting a transfer that later errors.
