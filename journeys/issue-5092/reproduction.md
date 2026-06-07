# issue-5092 — Robust handling of assessments that become group_work while already open

Upstream: [PrairieLearn/PrairieLearn#5092](https://github.com/PrairieLearn/PrairieLearn/issues/5092)
(2026 vocabulary note: the codebase has been refactored `group_work` → `team_work`, `groups` → `teams`,
`group_id` → `team_id`. The bug and its semantics are unchanged.)

## Problem
An assessment can be switched to `groupWork: true` (config + sync) **after** students already have
individual (non-group) assessment instances open. Sync sets `assessments.team_work = (groups != null)`
unconditionally (`sync/fromDisk/assessments.ts:436`) — there is **no gate** preventing the flip while
individual instances exist. The existing individual instances (`assessment_instances.team_id IS NULL`,
`user_id` set) are then mishandled by code paths that assume every instance of a `team_work` assessment
is a group instance.

## Reproduce steps
1. Seed a normal (non-group) Homework assessment; let a student create an individual instance with some work.
2. In the worktree course content, flip that assessment to `groupWork: true` and re-sync.
3. Exercise:
   - **Student** opens their own (pre-existing, individual) instance page.
   - **Instructor/staff** opens that same student instance page (the per-student assessment-instance view).

## Expected vs actual
- **Student** — expected: a usable page (or at least a clear, recoverable message). **Actual: HTTP 403
  "Access denied" with no means to recover** (reported live 2025-04-01 in the issue comments).
- **Instructor** — expected: the student's instance renders. **Actual: 500 "Incorrect rowCount: 0"**
  (reported live in the same comment).

## Root-cause hypothesis (two independent sites, same false assumption: team_work ⇒ this instance is a group instance)

1. **Student "Access denied"** — `sprocs/authz_assessment_instance.sql` (lines ~114-120). When
   `group_work=true` the authorization branch does
   `NOT EXISTS (SELECT 1 FROM team_users ... WHERE gu.team_id = assessment_instance.team_id ...)`.
   For an individual instance `team_id IS NULL`, so the membership lookup returns nothing → `NOT EXISTS`
   is TRUE → `authorized := authorized AND has_course_instance_permission_view`. A student
   (no view permission) becomes **unauthorized** even though they own the instance. The owner check that
   applies to the non-group branch (`authz_data.user.id = assessment_instance.user_id`) is never consulted
   for an individual instance once the assessment is group work.

2. **Instructor "Incorrect rowCount"** — `pages/studentAssessmentInstance/studentAssessmentInstance.ts`
   (~line 275-289). The GET handler branches on **`res.locals.assessment.team_work`** (assessment-level
   flag). For a `team_work` assessment it unconditionally calls
   `getGroupInfo(res.locals.assessment_instance.team_id!, ...)`. The `!` is a lie for an individual
   instance (`team_id` is null); `getGroupInfo` → `queryRow(select_group, {group_id: null})` returns 0 rows
   → **"Incorrect rowCount: 0"**. The branch should key off whether **this instance** is a group instance
   (`assessment_instance.team_id`), not the assessment-level flag.

## Ring-0 suspect files
- `apps/prairielearn/src/sprocs/authz_assessment_instance.sql` (student authz)
- `apps/prairielearn/src/pages/studentAssessmentInstance/studentAssessmentInstance.ts` (instructor render)

## Layer mapping
SQL sproc (authz) + Express page handler (render) — reproduce via the booted stack with `fetchCheerio`
against both personas; trace ring-0 with SQL/handler logs. Smallest sufficient layer: a route-level test
using `helperServer` that flips `team_work` on a seeded individual instance and hits both pages.

## Already-resolved check
NO. The worktree base (e21c3f14, 2026-06-05 = current master) still contains both faulty sites verbatim,
and the 2025-04-01 issue comment reports the exact two symptoms. The instructor *students-table* page
(`instructorAssessmentInstances` via tRPC `assessment-instances.sql`) was separately refactored to use
LEFT JOINs and is robust to the mix — so the remaining live bug is the per-instance student/staff view +
the authz sproc, which is what this journey fixes.

## Issue body (original)
```
On both the "students" page for an assessment, and the manual grading page that, the code sort of assumes
that all instances of an assessment are either group work or NOT group work, but this isn't necessarily
true because an assessment could be changed to group work while open.
```
