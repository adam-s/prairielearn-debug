import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #958 — observe, through the live UI, that a no-credit access rule does not
// record points for a genuine student. Drives testCourse hw9-noCreditPoints
// (seeded by setup.sh): a 2020 credit:100 window and a 2021+ active:true, credit:0
// window. We act as a real enrolled NON-STAFF student (an instructor/admin gets a
// 100% staff-override credit and so would never hit the credit=0 path), submit a
// perfect answer in the no-credit window, then view the instructor instances page.
//
// The authoritative RED->GREEN is PL's own test (noCreditPoints.test.ts). Here the
// DB after the flow is the evidence: BASE records points=10, FIXED leaves points=0
// (the headline Score% reads 0% in both — it is already floored — so the change is
// purely in the points column).
const ASSESSMENT_ID = process.env.PL_ASSESSMENT_ID ?? '64';
const CI = process.env.PL_COURSE_INSTANCE ?? '2';
const VARIANT = process.env.PL_VARIANT ?? 'fixed';
const STUDENT_UID = process.env.PL_STUDENT_UID ?? 'nocredit-student@example.com';
const NO_CREDIT_DATE = '2022-06-01T00:00:01Z';

test('no-credit points evidence', async ({ page, context }) => {
  resetSteps();
  const base = process.env.PL_BASE_URL ?? 'http://127.0.0.1:3011';
  const host = new URL(base).hostname;

  // Log in (dev admin) then EMULATE a genuine enrolled student; pin to no-credit window.
  await setPersona(page, context, 'admin');
  await context.addCookies([
    { name: 'pl_test_date', value: NO_CREDIT_DATE, domain: host, path: '/' },
    { name: 'pl2_requested_uid', value: STUDENT_UID, domain: host, path: '/' },
  ]);

  const start = await gotoRendered(page, `/pl/course_instance/${CI}/assessment/${ASSESSMENT_ID}/`);
  expect(start.rendered, `assessment did not render: ${start.reason}`).toBe(true);

  const qLink = page.locator('a').filter({ hasText: /HW9\.1\./ }).first();
  await expect(qLink).toBeVisible();
  await qLink.click();
  await page.waitForLoadState('domcontentloaded');

  const input = page.locator('input[name$="s"]').first();
  await expect(input).toBeVisible();
  await input.fill('100');
  const gradeBtn = page.locator('button.question-grade, button:has-text("Save & Grade")').first();
  await expect(gradeBtn).toBeVisible();
  await gradeBtn.click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(800);
  await shot(page, `${VARIANT}-student-question-graded`);

  // Instructor view of per-student Score/Points (clear the student emulation first).
  await context.clearCookies({ name: 'pl2_requested_uid' });
  await setPersona(page, context, 'admin');
  await context.addCookies([
    { name: 'pl_test_date', value: NO_CREDIT_DATE, domain: host, path: '/' },
  ]);
  const inst = await gotoRendered(
    page,
    `/pl/course_instance/${CI}/instructor/assessment/${ASSESSMENT_ID}/instances`,
  );
  expect(inst.rendered, `instances page did not render: ${inst.reason}`).toBe(true);
  await page.waitForTimeout(1500);
  await shot(page, `${VARIANT}-instructor-instances`, { fullPage: true });
});
