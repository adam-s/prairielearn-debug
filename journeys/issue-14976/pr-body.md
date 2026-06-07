# Description

**What this fixes:** a fully-completed "Getting Started" checklist now auto-dismisses instead of nagging the instructor forever.

| Before — checklist (and nav tab) still shown when complete | After — auto-dismissed, redirected, nav tab gone |
| --- | --- |
| ![before](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14976/evidence-assets/14976-before.jpg) | ![after](https://raw.githubusercontent.com/adam-s/PrairieLearn/evidence/issue-14976/evidence-assets/14976-after.jpg) |
| *All required tasks complete (the "add staff" task is optional), yet it persists.* | *Redirected to instances with a success flash; the "Getting Started" tab is gone.* |

**Upstream issue:** [`PrairieLearn/PrairieLearn#14976`](https://github.com/PrairieLearn/PrairieLearn/issues/14976)
closes #28

**Root cause:** the Getting Started page's GET handler always re-rendered the checklist; nothing dismissed it on completion. `courses.show_getting_started` gates every entry point (the page and the SideNav tab), so it just kept showing.

**The change (before → after):**

```ts
// before — always render the checklist
res.send(InstructorCourseAdminGettingStarted({ resLocals: res.locals,
  tasks: await getGettingStartedTasks({ course: res.locals.course }) }));

// after — auto-dismiss once every REQUIRED task is complete, then redirect
const tasks = await getGettingStartedTasks({ course: res.locals.course });
if (res.locals.course.show_getting_started &&
    res.locals.authz_data.has_course_permission_edit &&
    !res.locals.course.example_course &&
    tasks.every((task) => task.isComplete || task.optional)) {
  await updateCourseShowGettingStarted({ course_id: res.locals.course.id, show_getting_started: false });
  flash('success', 'You have completed the getting started checklist, so it has been dismissed. You can restore it from your course settings.');
  res.redirect(`${res.locals.urlPrefix}/course_admin/instances`);
  return;
}
res.send(InstructorCourseAdminGettingStarted({ resLocals: res.locals, tasks }));
```

The "Add course staff" task is marked `optional: true` (it already tells solo instructors to skip it), and the completion check honors it — so a solo instructor's finished checklist dismisses too.

**Why this is correct:**
- `show_getting_started` is the single flag behind every entry point, so clearing it on completion hides the checklist *and* the nav tab in one place.
- Guarded to an editor on a real (non-example) course that still has it enabled, so it can't fire for viewers, example courses, or already-dismissed courses.
- "Complete" honors the optional task — otherwise a solo instructor (1 staff) would never auto-dismiss (the red-team sibling case).

**Regression check (blast radius):**
- **Changed:** the Getting Started GET handler; `GettingStartedTaskInfo` gains an optional `optional` field; the "add staff" task sets it. The dismiss reuses the existing `updateCourseShowGettingStarted` + `flash` (same as the manual Dismiss button).
- **Unchanged:** the manual Dismiss button; an incomplete checklist still renders; viewers/example courses are untouched (guarded); `optional` is additive (other tasks default to required).

**Alternatives considered:**
- Hide the nav tab by computing task completion in the SideNav — rejected: it would recompute the four task queries on every page render; auto-dismissing the flag once is cheaper and hides every entry point.

- [x] I have disclosed the level of AI assistance used: **majority of implementation** — reproduced, diagnosed, fixed, and tested with Claude Code via the PrairieLearn debug harness; reviewed by @adam-s.

# Testing

**Regression test added:** `apps/prairielearn/src/tests/e2e/gettingStarted.spec.ts` — enables the checklist on the (complete) test course, opens it, and asserts it redirects to instances, shows the dismissal flash, drops the "Getting Started" tab, and persists `show_getting_started=false`. **Fails on the base branch (checklist still shown), passes with this change.**

**Suite results (no new failures):**
- `vitest run` (repo-root JS/TS suite) — passes.
- Closest apps/prairielearn route neighbors — `instructorCourseAdminInstances`, `instructorCourseAdminSettings` (23 tests) — pass.
- The change is inert for existing tests: the redirect only fires for a non-example, *fully-complete* course with the checklist enabled, a state no existing test sets up.
Run the test: `pnpm --filter @prairielearn/prairielearn exec playwright test src/tests/e2e/gettingStarted.spec.ts`

**Manual verification:** the before/after above are real renders of the instructor Getting Started flow on a finished course.
