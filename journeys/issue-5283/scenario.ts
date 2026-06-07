import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue 5283: adding course staff with a UID that resolves to no known user
// (truncated UID / wrong format / never-logged-in) succeeds SILENTLY. The backend
// procedure `courseStaff.insertByUserUids` returns `unknownUsers` for exactly this
// case, but the AddUsersModal `onSuccess` handler in StaffTable.tsx only reads
// `data.errors`, so on `errors.length === 0` it just closes the modal with no
// message. The instructor only later finds the person listed as red "Unknown user".
//
//   before fix: submit an unknown UID -> modal closes, NO warning shown.
//   after fix:  submit an unknown UID -> a warning lists the UID and tells the
//               instructor to verify the format (the modal stays open).
//
// The staff page lives at the course_instance instructor route below.

const STAFF = '/pl/course_instance/1/instructor/course_admin/staff';
const UNKNOWN_UID = 'truncated_staff'; // no domain — will not match any known user

test('reproduce', async ({ page, context }) => {
  resetSteps();
  // The staff page + "Add users" form require course Owner (requireCoursePermissionOwn).
  // The `instructor` persona emulates effective role "Editor", which is denied (403),
  // so use `admin` — the raw dev user with full owner access — to reach the form.
  await setPersona(page, context, 'admin');

  // Staff page before — render-gate, then capture starting point.
  const r = await gotoRendered(page, STAFF);
  expect(r.rendered, `staff page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'staff-before'); // → 01

  // Open the "Add users" modal.
  await page.getByRole('button', { name: 'Add users' }).click();
  const modal = page.locator('.modal').filter({ hasText: 'Add users' });
  await modal.waitFor({ state: 'visible' });

  // Enter an unknown/mis-formatted UID and a course role.
  await modal.locator('#addUsersInputUid').fill(UNKNOWN_UID);
  await modal.locator('#addUsersInputCourseRole').selectOption('Viewer');
  await shot(page, 'modal-filled'); // → 02

  // Submit and let the mutation settle.
  await modal.getByRole('button', { name: 'Add users' }).click();
  await page.waitForTimeout(1500); // mutation round-trip (no networkidle in PL)
  await shot(page, 'after-submit'); // → 03 — the key evidence frame

  // The warning heading we expect AFTER the fix. Before the fix the modal silently
  // closes and this is never shown, so this assertion fails (red repro). The
  // screenshot at 03 captures the difference either way.
  await expect(
    page.getByText('The following UIDs did not match any known user:'),
  ).toBeVisible({ timeout: 5000 });
  // And the offending UID is listed inside that warning.
  await expect(page.getByRole('listitem').filter({ hasText: UNKNOWN_UID })).toBeVisible();
});
