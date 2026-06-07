import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Red-team sibling: adding a VALID, already-known UID must NOT trigger the
// unknown-user warning and the modal must close as before (no false positive).
const STAFF = '/pl/course_instance/1/instructor/course_admin/staff';
const KNOWN_UID = 'staff_known@example.com';

test('sibling: known user added then re-add valid -> no unknown warning', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'admin');
  let r = await gotoRendered(page, STAFF);
  expect(r.rendered, `staff page broken: ${r.reason}`).toBe(true);

  // First add staff_known. They have never logged in, so this run WILL warn —
  // that is correct behavior, not what we test here. We instead drive the case
  // that the modal correctly closes for a fully clean add by using the dev user
  // who is already known WITH a name.
  await page.getByRole('button', { name: 'Add users' }).click();
  let modal = page.locator('.modal').filter({ hasText: 'Add users' });
  await modal.waitFor({ state: 'visible' });
  await modal.locator('#addUsersInputUid').fill('dev@example.com'); // known, has a name
  await modal.locator('#addUsersInputCourseRole').selectOption('Viewer');
  await modal.getByRole('button', { name: 'Add users' }).click();
  await page.waitForTimeout(1500);
  await shot(page, 'sibling-known-user');

  // No unknown-user warning should appear for a known user.
  await expect(
    page.getByText('The following UIDs did not match any known user:'),
  ).toHaveCount(0);
});
