import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Reproduce issue #12579: in the post-reservation Exam-mode grace period, a
// student viewing their finished CBTF exam sees the score even though every
// allowAccess rule sets showClosedAssessmentScore: false.
//
// setup.sh reconfigured exam 6 (exam/instantFeedbackPrairieTest, a real
// PrairieTest-linked exam, modern_access_control = FALSE → legacy SQL path) with
// the issue's exact allowAccess (a PT-gated Exam rule + an active:false
// fallback, both hiding the closed score) and seeded a CLOSED instance (87%) for
// student@example.com.
//
// The leak surfaces on the student GRADEBOOK: the score bar / "87%" renders even
// though access is denied and the score is configured hidden. We view it as the
// student in Exam mode (the `pl_test_mode=Exam` dev override — the same
// mechanism PL's own unit tests use), simulating the ~30-min grace period where
// the student is still in Exam mode but has no active PrairieTest reservation.

const BASE = 'http://127.0.0.1:3011';
const COURSE_INSTANCE_ID = 1;

test('reproduce: closed CBTF exam score leaks on gradebook in Exam-mode grace period', async ({
  page,
  context,
}) => {
  resetSteps();

  // 1. Dev login, then emulate the real student (uid + course role None) and
  //    force Exam mode (the grace-period state).
  await setPersona(page, context, 'student', { baseUrl: BASE });
  await context.addCookies([
    { name: 'pl2_requested_uid', value: 'student@example.com', domain: '127.0.0.1', path: '/' },
    { name: 'pl_test_mode', value: 'Exam', domain: '127.0.0.1', path: '/' },
  ]);

  // 2. Open the student gradebook (renders even when the assessment is denied).
  const r = await gotoRendered(page, `/pl/course_instance/${COURSE_INSTANCE_ID}/gradebook`, {
    baseUrl: BASE,
  });
  expect(r.rendered, `gradebook broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'gradebook-grace-period'); // 01

  // 3. Detect the leak: the score bar (div.progress) and the visible "87%" for
  //    the PrairieTest exam row.
  const progressBars = await page.locator('div.progress').count();
  const scoreNotShown = await page.locator('text=Score not shown').count();
  const bodyText = await page.evaluate(() => document.body?.innerText ?? '');
  const shows87 = /\b87(\.0+)?\s*%/.test(bodyText);

  console.log(
    `LEAK-PROBE: progressBars=${progressBars} scoreNotShown=${scoreNotShown} shows87=${shows87} httpStatus=${r.status}`,
  );

  // 4. Assert the FAILURE we expect on a real repro (score visible). After the
  //    fix this flips: no score bar, score withheld for the denied exam.
  expect(
    progressBars > 0 && shows87,
    'EXPECTED LEAK: closed CBTF exam score should be visible on base (bug), hidden after fix',
  ).toBe(true);
});
