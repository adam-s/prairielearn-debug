import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-5757 is a DB-layer logic bug (case-sensitive UID comparison creates a
// duplicate orphan user). The authoritative empirical reproduction is the
// DB-backed vitest, run RED-on-base / GREEN-with-fix:
//
//   ./scripts/run-pl-tests.sh --issue 5757 apps/prairielearn/src/models/user.test.ts
//
// On base it fails (3 assertions, incl. "expected '2' to equal '1'" — two user
// rows created for one person). With the fix it passes (4/4). There is no
// rendered surface change, so this browser scenario only render-gates the
// instructor course-admin staff page (the page that triggers the buggy path)
// to confirm the app is healthy under the fix.

test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course_instance/1/instructor/course_admin/staff');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'course-admin-staff'); // → 01-course-admin-staff.png
});
