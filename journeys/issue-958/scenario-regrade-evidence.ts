import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #137-A evidence — instructor regrade after a no-credit submission.
// Two stages share one seeded DB (no golden reset between them):
//   STAGE=seed   : as a genuine student, earn for-credit points (50%), then make a
//                  no-credit submission. (Host then corrupts the recorded instance
//                  points to a clearly-stale value via docker exec.)
//   STAGE=regrade: as instructor, screenshot the stale points (BEFORE regrade),
//                  run the regrade through the real UI, then screenshot the points
//                  AFTER. With the buggy gate the regrade no-ops (stale value
//                  persists); with the fix it recomputes the earned points.
const ASSESSMENT_ID = process.env.PL_ASSESSMENT_ID ?? '36';
const CI = process.env.PL_COURSE_INSTANCE ?? '1';
const VARIANT = process.env.PL_VARIANT ?? 'fixed';
const STAGE = process.env.PL_STAGE ?? 'seed';
const STUDENT_UID = process.env.PL_STUDENT_UID ?? 'regrade-evidence-student@example.com';
const CREDIT_DATE = '2020-06-01T00:00:01Z';
const NO_CREDIT_DATE = '2022-06-01T00:00:01Z';

async function gradeFirstQuestion(page: any, scorePercent: string) {
  const qLink = page
    .locator('a')
    .filter({ hasText: /HW21\.1\./ })
    .first();
  await expect(qLink).toBeVisible();
  await qLink.click();
  await page.waitForLoadState('domcontentloaded');
  const input = page.locator('input[name$="s"]').first();
  await expect(input).toBeVisible();
  await input.fill(scorePercent);
  const gradeBtn = page
    .locator('button.question-grade, button:has-text("Save & Grade")')
    .first();
  await expect(gradeBtn).toBeVisible();
  await gradeBtn.click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(800);
}

test('regrade evidence', async ({ page, context }) => {
  resetSteps();
  const base = process.env.PL_BASE_URL ?? 'http://127.0.0.1:3011';
  const host = new URL(base).hostname;

  if (STAGE === 'seed') {
    // Earn for-credit points (50%) as a genuine enrolled student.
    await setPersona(page, context, 'admin');
    await context.addCookies([
      { name: 'pl_test_date', value: CREDIT_DATE, domain: host, path: '/' },
      { name: 'pl2_requested_uid', value: STUDENT_UID, domain: host, path: '/' },
    ]);
    const start = await gotoRendered(page, `/pl/course_instance/${CI}/assessment/${ASSESSMENT_ID}/`);
    expect(start.rendered, `assessment did not render: ${start.reason}`).toBe(true);
    await gradeFirstQuestion(page, '50');

    // One no-credit submission (0%) in the no-credit window.
    await context.clearCookies({ name: 'pl_test_date' });
    await context.addCookies([
      { name: 'pl_test_date', value: NO_CREDIT_DATE, domain: host, path: '/' },
    ]);
    const start2 = await gotoRendered(
      page,
      `/pl/course_instance/${CI}/assessment/${ASSESSMENT_ID}/`,
    );
    expect(start2.rendered, `assessment did not re-render: ${start2.reason}`).toBe(true);
    await gradeFirstQuestion(page, '0');
    return;
  }

  // STAGE === 'regrade' — instructor view + regrade.
  await context.clearCookies({ name: 'pl2_requested_uid' });
  await setPersona(page, context, 'admin');
  await context.addCookies([
    { name: 'pl_test_date', value: NO_CREDIT_DATE, domain: host, path: '/' },
  ]);
  const instancesUrl = `/pl/course_instance/${CI}/instructor/assessment/${ASSESSMENT_ID}/instances`;

  const inst1 = await gotoRendered(page, instancesUrl);
  expect(inst1.rendered, `instances did not render: ${inst1.reason}`).toBe(true);
  // Render-gate: a data row with a Points cell must be present.
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1200);
  await shot(page, `${VARIANT}-1-before-regrade-instances`, { fullPage: true });

  // Trigger the regrade through the real UI: select all, open the actions dropdown,
  // choose Regrade, confirm in the modal.
  const selectAll = page.locator('thead input[type="checkbox"]').first();
  if (await selectAll.isVisible().catch(() => false)) {
    await selectAll.check().catch(() => {});
  }
  const actions = page
    .locator('button:has-text("With selected"), button:has-text("Action"), [data-bs-toggle="dropdown"]')
    .first();
  await actions.click().catch(() => {});
  await page.waitForTimeout(300);
  const regradeItem = page.locator('text=Regrade').first();
  await regradeItem.click();
  await page.waitForTimeout(500);
  // Confirm in the modal (primary "Regrade" button).
  const confirm = page.locator('.modal-footer button:has-text("Regrade")').first();
  await expect(confirm).toBeVisible({ timeout: 10000 });
  await confirm.click();
  // The mutation redirects to the job-sequence page on success.
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(2500);

  const inst2 = await gotoRendered(page, instancesUrl);
  expect(inst2.rendered, `instances did not re-render: ${inst2.reason}`).toBe(true);
  await expect(page.locator('table tbody tr').first()).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(1200);
  await shot(page, `${VARIANT}-2-after-regrade-instances`, { fullPage: true });
});
