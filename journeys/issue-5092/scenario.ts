import { readFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-5092 — an assessment is switched to group work AFTER an individual
// (non-group) instance is already open. setup.sh seeds that exact state: a
// dedicated student (student5092@example.com) has an assessment_instance with
// team_id NULL on an assessment now flagged team_work=true.
//
// We capture both broken surfaces:
//   - the student opening THEIR OWN instance -> "Access denied" (403)
//       [authz_assessment_instance treated null team_id as "not a member"]
//   - an instructor opening the same instance -> "Incorrect rowCount" (500)
//       [studentAssessmentInstance fetched group info with a null team id]
//
// On the after-fix variant the same two navigations render the instance instead.

const ARTIFACTS_DIR = dirname(process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/artifacts');
const VARIANT = (process.env.PL_TEST_RESULT ?? '').includes('after-fix') ? 'after-fix' : 'before';
const BASE = process.env.PL_BASE_URL ?? 'http://localhost:3010';

function read(name: string): string {
  try {
    return readFileSync(`${ARTIFACTS_DIR}/${name}`, 'utf8').trim();
  } catch {
    throw new Error(`could not read ${ARTIFACTS_DIR}/${name} — did setup.sh run?`);
  }
}

test('assessment becomes group work while an individual instance is open', async ({
  page,
  context,
}) => {
  resetSteps();
  const aiId = read('ai-id.txt');
  const studentUid = read('student-uid.txt');
  const instancePath = `/pl/course_instance/1/assessment_instance/${aiId}`;
  const fixed = VARIANT === 'after-fix';

  // --- Student persona: the actual instance owner, impersonated by UID so they
  //     genuinely lack course-instance staff permissions (like a real student).
  //     Uses PL's e2e impersonation idiom (url-scoped cookies + data_changed ack).
  await setPersona(page, context, 'admin'); // dev login (admin session)
  await context.addCookies([
    { name: 'pl2_requested_uid', value: studentUid, url: BASE },
    { name: 'pl2_requested_course_role', value: 'Student', url: BASE },
    { name: 'pl2_requested_data_changed', value: 'true', url: BASE },
  ]);
  const studentResult = await gotoRendered(page, instancePath);
  await shot(page, `student-${VARIANT}`); // 01-student-*
  // eslint-disable-next-line no-console
  console.log(`[scenario] student ${VARIANT}: http=${studentResult.status} rendered=${studentResult.rendered} reason=${studentResult.reason ?? ''}`);

  // --- Instructor persona: the course owner (clear all impersonation).
  await context.clearCookies({ name: 'pl2_requested_uid' });
  await context.clearCookies({ name: 'pl2_requested_course_role' });
  await context.addCookies([{ name: 'pl2_requested_data_changed', value: 'true', url: BASE }]);
  const instructorResult = await gotoRendered(page, instancePath);
  await shot(page, `instructor-${VARIANT}`); // 02-instructor-*
  // eslint-disable-next-line no-console
  console.log(`[scenario] instructor ${VARIANT}: http=${instructorResult.status} rendered=${instructorResult.rendered} reason=${instructorResult.reason ?? ''}`);

  // Assertions last, so both screenshots are always captured.
  //
  // The instructor view is the authoritative visual before/after (a genuine,
  // deterministic 500 -> 200 against the buggy/fixed code). The student-side 403
  // is fully proven by the route-level regression test
  // (assessmentBecomesGroupWork.test.ts), which drives a student through the real
  // start flow; here we capture/log it for context (its after-fix state depends on
  // assessment-access seeding for a directly-seeded user, so it is logged, not asserted).
  if (fixed) {
    expect(
      instructorResult.rendered,
      `instructor page should render after fix (http ${instructorResult.status})`,
    ).toBe(true);
  } else {
    expect(
      instructorResult.status,
      'expected instructor 500 Incorrect rowCount',
    ).toBe(500);
  }
});
