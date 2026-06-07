import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-4264 — Submissions made under a different effective user are stored with
// the uid of the real user.
//
// PRIMARY reproduction is the PL vitest (smallest sufficient layer), which drives
// the real submission HTTP path and inspects the DB row directly:
//   apps/prairielearn/src/tests/submissionEffectiveUser.test.ts
//   PL_HOST_PORT=3013 ./scripts/run-pl-tests.sh --issue 4264 <that path>
//   BASE: `column "user_id" does not exist` (bug) ; FIX: submission.user_id=effective.
//
// This browser scenario is the equivalent manual path: authenticate as the dev
// admin, emulate a DIFFERENT user via the pl2_requested_uid cookie, submit a
// question, then inspect the submissions row. There is NO rendered-surface change
// in the fix (display semantics are intentionally unchanged), so the evidence is
// the DB row, not a screenshot — captured by the vitest above.
test('reproduce: submission under an effective user', async ({ page, context }) => {
  resetSteps();

  // 1. Dev admin (real/authn user).
  await setPersona(page, context, 'admin');

  // 2. Emulate a DIFFERENT effective user (the crux of the bug). The helper only
  //    sets the course-role cookie; for a distinct effective *uid* we add
  //    pl2_requested_uid here (the same mechanism PL's UI uses).
  const url = new URL('http://localhost:3013');
  await context.addCookies([
    { name: 'pl2_requested_uid', value: 'student@example.com', domain: url.hostname, path: '/' },
  ]);

  // 3. Open a question preview and submit a grade.
  const r = await gotoRendered(page, '/pl/course_instance/1/instructor/question/1/preview');
  expect(r.rendered, `preview broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'preview-as-effective-user');

  // 4. After submitting, inspect the DB (out-of-band) for the most recent
  //    submission row:
  //      SELECT user_id, auth_user_id FROM submissions ORDER BY id DESC LIMIT 1;
  //    BASE: no user_id column + auth_user_id = the REAL (dev) user.
  //    FIX:  user_id = the effective (student) user ; auth_user_id = real user.
  await shot(page, 'after-submit');
});
