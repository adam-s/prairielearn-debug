# Description

**What this fixes:** Course staff using "Student view without access restrictions" on a group (team-work) assessment can now preview it as a singleton temporary group, instead of being stuck on the student group-join gate.

### Instructor-assigned groups (students may not self-organize)

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-6636/evidence-assets/before-instructor-assigned.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-6636/evidence-assets/after-instructor-assigned.jpg) |
| *Dead end: "Please wait for the instructor to assign groups", no way in.* | *Staff are placed in a singleton group ("group1") with a working Start button.* |

### Self-organizable groups

| Before | After |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-6636/evidence-assets/before-self-organizable.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-6636/evidence-assets/after-self-organizable.jpg) |
| *Staff must hand-create or join a throwaway group before they can preview.* | *Staff enter a singleton group automatically; Start (and role management) is available.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#6636`](https://github.com/PrairieLearn/PrairieLearn/issues/6636)

**Root cause:** `apps/prairielearn/src/pages/studentAssessment/studentAssessment.ts` (GET handler). For a team-work assessment, when `getGroupId(...) === null` the page renders the student join/create gate with no exception for an effective user who still holds instructor permissions — which is exactly what "Student view without access restrictions" is. (`canDeleteAssessmentInstance` in `assessment.shared.ts` documents the same distinction: the effective `has_course_*` flags are retained only in "student view without access restrictions", and cleared in plain "student view".)

**The change (before → after):**

```ts
// before — staff with no group fall straight through to the student join/create gate:
const groupId = await getGroupId(res.locals.assessment.id, res.locals.user.id);
const groupInfo = groupId === null ? null : await getGroupInfo(groupId, groupConfig);

// after — staff using "student view without access restrictions" get a singleton group:
let groupId = await getGroupId(res.locals.assessment.id, res.locals.user.id);
if (
  groupId === null &&
  (res.locals.authz_data.has_course_instance_permission_view ||
    res.locals.authz_data.has_course_permission_preview)
) {
  const group = await createGroup({
    course_instance: res.locals.course_instance,
    assessment: res.locals.assessment,
    group_name: null,
    uids: [res.locals.user.uid],
    authn_user_id: res.locals.authn_user.id,
    authzData: res.locals.authz_data,
  });
  groupId = group.id;
}
const groupInfo = groupId === null ? null : await getGroupInfo(groupId, groupConfig);
```

**Why this is correct:**
- It implements the reporter's requested behavior exactly: staff already in a group keep it (the block only runs when `groupId === null`); otherwise they enter as a singleton member of a temporary group.
- The predicate `has_course_instance_permission_view || has_course_permission_preview` is the same one the navbar uses to label the view "student view without access restrictions". It is true for staff in that view and false for a real student (and for an instructor genuinely impersonating a student in plain "student view"), so those users remain correctly gated.
- It reuses `createGroup` — the same helper the student `create_group` action calls. Group self-authz (`student_authz_create`/`join`) is checked at the route action level, not inside the helper, so calling it here for staff is consistent with how groups are created elsewhere.

**Regression check (blast radius):**
- **Changed symbol:** the `studentAssessment` GET handler's group branch. The only new call is `createGroup`, already imported and used by this same file's `create_group` POST action; its behavior is unchanged.
- **POST `new_instance`:** unchanged. Its `groupId === null → 403` guard is reached only after the GET page renders a "Start assessment" button, which now only appears once the group exists — so staff Start works and the guard still protects genuinely-ungrouped users.
- **Unchanged behavior:** real students on group assessments still get the join/create gate (predicate is false); covered by `groupStudent`/`groupExam` (82 tests, all green) and by the new test's third case. Non-group assessments are unaffected (the block is inside the existing `team_work` branch, after the `!team_work` early return).
- **Idempotent:** four consecutive staff GETs on one assessment create exactly one group (verified against the DB) — no duplicate groups on reload, because `groupId` is non-null on subsequent loads.
- **Red-team (siblings in the same class):** real student → still gated, no auto-group (asserted); staff already in a group → group kept, no second group; Exam group assessment → same path, `groupExam` green; staff reload → single group. None re-create the failure.

**Alternatives considered:**
- *Relax the gate to show a "Start" button without a group (let `makeAssessmentInstance` run with a null group).* Rejected: it diverges from how every group assessment instance is keyed (by team), would require special-casing downstream grading/roles, and the reporter specifically asked for a singleton temporary group — which keeps staff on the exact same code path real groups use.
- *Use the `authn_*` permission flags (as `canDeleteAssessmentInstance` does).* Rejected: those are true in **both** student views, which would wrongly let an instructor previewing as a real student (plain "student view") skip the gate. The effective flags are the correct, narrower predicate.

# Testing

**Reproduction (before the fix):** as course staff in "Student view without access restrictions", open a team-work assessment you are not grouped in → you get the create/join form, or "Please wait for the instructor to assign groups", and no Start button.

**Regression test added:** `apps/prairielearn/src/tests/studentAssessmentGroupStaffPreview.test.ts` (+ `.test.sql`) — fails on the base branch (staff cases), passes with this change. It covers: (1) staff on a self-organizable group assessment get a singleton group + Start, exactly one group created; (2) staff bypass the dead-end gate on an instructor-assigned group assessment; (3) a real student still hits the gate and gets no auto-group (scoping check — green on base and fix).

**Neighbors:** `groupStudent`, `groupExam`, `groupRole`, `groupRolePermissions`, `instructorAssessmentGroups`, `groupScoreAndSync`, and `access` all pass.

**Manual verification:** the before/after screenshots above (course-staff persona, `/pl/course_instance/:id/assessment/:id`). Trace at the decision point confirms the deciding flags: staff `has_course_instance_permission_view: true` → singleton created; real student `…: false` → gate preserved.

# Related work

This is distinct from the open draft PR **#14467** ("Avoid crash for instructor preview of assessment with group work"), which fixes a *crash* that occurs when an assessment instance was created **before** group work was enabled on the assessment (a stale `user_id`/null `team_id` instance hitting `getGroupInfo(null, …)`). That is a different mechanism (a stale-instance redirect/render crash) on a different code path (`studentAssessmentRedirect` + `studentAssessmentInstance`). This PR addresses the *intended-but-wrong* join-gate behavior on the `studentAssessment` page for staff who have **no** instance yet. The two fixes are complementary and don't overlap in the lines they change.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via a PrairieLearn debug harness; reviewed by @adam-s.
