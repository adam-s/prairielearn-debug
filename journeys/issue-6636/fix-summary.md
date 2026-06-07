# Fix summary — issue-6636

Upstream: https://github.com/PrairieLearn/PrairieLearn/issues/6636 (OPEN)

## Problem (plain language)
When course staff use **"Student view without access restrictions"** on a group
("team work") assessment and are not in a group, PrairieLearn shows them the student
group-join/create gate — or, when students cannot self-organize, the dead-end message
"This is a group assessment. Please wait for the instructor to assign groups." Staff are
blocked from previewing the assessment even though they have full instructor access and
access restrictions are explicitly being bypassed.

## Root cause
`apps/prairielearn/src/pages/studentAssessment/studentAssessment.ts` (GET handler).
For a team-work assessment it computes `groupId = getGroupId(assessment, user)` and, when
`groupId === null`, renders the student join/create gate — with no exception for an
effective user who still holds instructor permissions. "Student view without access
restrictions" is exactly that user: an effective student who retains
`has_course_instance_permission_view`/`has_course_permission_preview` (the Navbar uses
this same predicate to label the view "student-no-rules"). Plain "Student view" loses
those flags, so a real student — and an instructor genuinely impersonating a student —
is correctly still gated.

## What changed and why
In the GET handler, before rendering the gate: if `groupId === null` **and** the effective
user has `has_course_instance_permission_view || has_course_permission_preview`
(i.e. student-view-without-restrictions), create a singleton group for them
(`createGroup({ uids: [user.uid], … })`) and continue with the normal flow. The page then
renders the group info + "Start assessment" button, exactly as the reporter requested:
staff already in a group keep it; otherwise they enter as a singleton member of a
temporary group. Real students are untouched (the predicate is false for them).

This is the smallest sufficient change: it reuses the existing `createGroup` helper (the
same one the student "create group" action calls — group-authz is enforced at the route
level, not inside the helper), needs no new fields, and the POST `new_instance` path keeps
working unchanged because the group now exists by the time "Start" is clicked.

## Evidence (empirical)
Ring-0 trace at the decision point (`logs/trace.log`) — the deciding line:

    studentAssessment:GET group-branch {"assessment_id":"13","team_work":true,
      "user_uid":"dev@example.com","groupId":null,"has_ci_view":true,
      "has_course_preview":true,"student_authz_create":false,"student_authz_join":false}

vs. a real student on the same assessment:

    studentAssessment:GET group-branch {"assessment_id":"39",...,"groupId":null,
      "has_ci_view":false,"has_ci_edit":false,"has_course_preview":false,...}

- **Before (staff):** dead-end "Please wait for the instructor to assign groups", no Start
  button (instructor-assigned variant); or the create/join form (self-organizable variant).
- **After (staff):** singleton "group1" with the staff user as the sole member, "Start
  assessment" enabled. Screenshots: `evidence/{before,after}-{instructor-assigned,self-organizable}.jpg`.
- **Idempotent:** 4 staff GETs on the same assessment created exactly 1 group.

## Tests
- Regression: `apps/prairielearn/src/tests/studentAssessmentGroupStaffPreview.test.ts`
  (+ `.test.sql`). RED on base (2 staff cases fail), GREEN with the fix (3 pass). The third
  case asserts a real student still hits the gate and gets NO auto-group — it passes on
  both base and fix, proving the change is scoped to staff.
- Neighbors (all green): groupStudent + groupExam (82), groupRole (142),
  groupRolePermissions (2), instructorAssessmentGroups (14), groupScoreAndSync (30),
  access (43).

## Double-up
No open PR fixes this issue. The cross-referenced PR #9106 is merged and unrelated
("Enforce group role permissions"). DRAFT PR #14467 ("Avoid crash for instructor preview
of assessment with group work") addresses a *different* bug (a crash from a stale
pre-group-work assessment instance), not the join-gate behavior — see the PR's "Related
work" section. Not a true double-up.

GENERALIZE candidate: see REFLECT in the worker report.
