import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-13700 is a backend/data-layer bug (a soft-deleted course instance is
// copyable via the public-copy route because selectOptionalCourseInstanceById
// does not filter deleted_at). There is NO user-visible rendered change — the
// fix returns a 404 instead of initiating a copy. The empirical before/after is
// therefore at the DB / route layer, driven by the regression test:
//   apps/prairielearn/src/tests/courseInstanceCopyDeleted.test.ts
//   (RED on base — copy of a deleted public CI succeeds; GREEN with fix — 404).
//
// This scenario only render-gates the warm boot so the stack is confirmed live
// before run-pl-tests.sh exercises the route-level repro.

test('boot check', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course/1/course_admin/instances');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'boot-check');
});
