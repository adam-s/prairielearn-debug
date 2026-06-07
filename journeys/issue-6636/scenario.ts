import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-6636: an instructor using "Student view without access restrictions" on a group
// (team-work) assessment, while not in a group, is shown the student group-join gate /
// "wait to be assigned to a group" dead end instead of being let in as a singleton.
//
// In the harness, the dev login user is a site admin; viewing the STUDENT route with
// instructor course permissions IS "Student view without access restrictions"
// (effective student who still holds has_course_instance_permission_view). So we just
// hit the student assessment route directly.
//
// SCANNING (before fix): the dead-end / join gate is shown, no "Start assessment" button.
// AFTER FIX (--variant after-fix): a singleton temporary group is auto-created, the page
// shows the group info + an enabled "Start assessment" button.

const CI = '/pl/course_instance/1';
// run-journey.sh encodes the variant in PL_TEST_RESULT (…-after-fix.json).
const isAfterFix = (process.env.PL_TEST_RESULT ?? '').includes('after-fix');

async function openGroupAssessment(page: any, titleRe: RegExp): Promise<boolean> {
  const r = await gotoRendered(page, `${CI}/assessments`);
  if (!r.rendered) throw new Error(`assessments page broken: ${r.reason} (http ${r.status})`);
  const link = page.getByRole('link', { name: titleRe }).first();
  if ((await link.count()) === 0) return false;
  await link.click();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(400);
  return true;
}

test('instructor-assigned group assessment, staff student-view', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  await shot(page, 'assessments-list', { fullPage: true });
  const opened = await openGroupAssessment(page, /instructor-assigned/i);
  expect(opened, 'instructor-assigned group assessment link not found').toBe(true);

  await shot(page, 'instructor-assigned', { fullPage: true });
  const bodyText = (await page.locator('body').innerText()).toLowerCase();
  const hasStart = (await page.locator('#start-assessment').count()) > 0;
  console.log('[instructor-assigned] has #start-assessment =', hasStart);
  console.log('[instructor-assigned] PAGE TEXT:\n' + bodyText.slice(0, 1200));

  if (isAfterFix) {
    // Fixed: a singleton group exists, the dead-end is gone, Start is available.
    expect(
      bodyText.includes('wait for the instructor to assign groups'),
      'dead-end gate should be gone after fix',
    ).toBe(false);
    expect(hasStart, 'Start assessment button should be present after fix').toBe(true);
    await expect(page.locator('#start-assessment')).toBeEnabled();
  } else {
    // Before fix: the reported dead-end gate, no Start button.
    expect(
      bodyText.includes('wait for the instructor to assign groups'),
      'expected the dead-end group gate (repro of the bug)',
    ).toBe(true);
    expect(hasStart, 'Start button should be absent before fix').toBe(false);
  }
});

test('self-organizable group assessment, staff student-view', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const opened = await openGroupAssessment(page, /Group activity template$/i);
  expect(opened, 'self-organizable group assessment link not found').toBe(true);

  await shot(page, 'self-organizable', { fullPage: true });
  const bodyText = (await page.locator('body').innerText()).toLowerCase();
  const hasStart = (await page.locator('#start-assessment').count()) > 0;
  const hasJoinForm = (await page.locator('#create-form, #joingroup-form').count()) > 0;
  console.log('[self-organizable] has #start-assessment =', hasStart, 'hasJoinForm =', hasJoinForm);
  console.log('[self-organizable] PAGE TEXT:\n' + bodyText.slice(0, 1200));

  if (isAfterFix) {
    expect(hasStart, 'Start assessment button should be present after fix').toBe(true);
    expect(hasJoinForm, 'create/join form should be gone after fix').toBe(false);
  } else {
    expect(hasJoinForm, 'expected the student create/join form (repro of the bug)').toBe(true);
    expect(hasStart, 'Start button should be absent before fix').toBe(false);
  }
});
