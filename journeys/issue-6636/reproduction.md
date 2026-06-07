# issue-6636: Student view without access restrictions on a group assessment requires a group to access

Source: https://github.com/PrairieLearn/PrairieLearn/issues/6636

## Problem
When a course staff member uses **"Student view without access restrictions"** on a
group ("team work") assessment and is not yet in a group, PrairieLearn shows the
student group-join/create gate (and, when students may not self-organize, the dead-end
message "This is a group assessment. Please wait for the instructor to assign groups.").
Staff are blocked from previewing the assessment content even though they have full
instructor access and access restrictions are explicitly being bypassed.

## Reproduce
1. A course with a `groups`/team-work assessment (Homework). Strongest symptom when
   `studentPermissions.canCreateGroup = false` and `canJoinGroup = false`
   (instructor-assigned groups), but the gate also blocks staff when self-organization
   is allowed (they must manually create a throwaway group first).
2. As an instructor (course role with instance view/edit), open the assessment via the
   **student** route — i.e. "Student view without access restrictions": effective user
   keeps `has_course_instance_permission_view`/`..._preview`, only access *rules* are
   bypassed.
3. The instructor is not a member of any group for this assessment.

## Expected vs Actual
- Expected (per reporter): if staff are in an existing group, follow it; otherwise let
  staff access the assessment as a singleton member of a temporary group — so they can
  preview/test the assessment without first joining a group.
- Actual: staff get the student group-join/create UI, or the "wait for the instructor to
  assign groups" dead end, and cannot reach the assessment.

## Root-cause hypothesis
Server route / rendering. The `GET /` handler in `studentAssessment.ts` branches purely
on `assessment.team_work` + `getGroupId(...) === null`, with no allowance for an
effective user who still holds instructor permissions (the defining trait of
"student view without access restrictions"). For that user, when they are not in a group,
the handler should create a singleton group on demand and proceed, exactly as a real
student would after creating a one-person group, instead of rendering the join gate.

Ring-0 suspect file(s) for trace injection:
- `apps/prairielearn/src/pages/studentAssessment/studentAssessment.ts` (GET handler, group branch)
- supporting: `apps/prairielearn/src/lib/groups.ts` (`getGroupId`, `createGroup`),
  `apps/prairielearn/src/components/Navbar.tsx` (defines "student-no-rules" =
  retains `has_course_instance_permission_view`/`has_course_permission_preview`).

## Distinction: "Student view" vs "Student view without access restrictions"
From `Navbar.tsx`: with no impersonated UID, an effective student who **still** has
`has_course_permission_preview || has_course_instance_permission_view` is
`student-no-rules` ("without access restrictions"); one who has lost those is plain
`student`. The fix must apply only to the former — a real student (plain "Student view",
no instructor permissions) must still be required to join a group.

## Issue body
```
If an instructor switches to student view without access restrictions on a group assessment, and the instructor is _not_ in a group, then a message appears that the “student” must wait to be assigned to a group. While this does test that the group assignment requires a group to be able to access, this is not what I would consider to be the expected behavior. If the instructor is part of an existing group (to test out full group functionality), then it should follow that; else, it should allow the instructor to access the assessment as a singleton member of a temporary group.
```
