import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-12462 — "Improve messaging for Github link on staff page".
//
// ORIGINAL DEFECT (pre-refactor, PR #10316): the course staff page rendered an
// inline link "GitHub access settings page" → `${repoPrefix}/settings/access`,
// with copy "To change repository permissions, go to the GitHub access settings
// page." For a user without repo access that URL 404s, and the copy implies
// everyone can change permissions (misleading).
//
// CURRENT MASTER (base e21c3f14, after refactor PR #14565): the broken
// settings/access link + misleading copy are GONE. The staff page now shows a
// single, non-broken link "Learn more about GitHub access and course content /
// student data access levels" → docs.prairielearn.com/course/#course-staff,
// where the improved messaging now lives.
//
// This scenario PROVES the resolution on master (Part I):
//   (A) the staff page renders with NO broken settings/access link and NO
//       misleading inline "GitHub access settings page" anchor, and
//   (B) the replacement docs link IS present (revealed in the change-access modal).

const STAFF_URL = '/pl/course_instance/1/instructor/course_admin/staff';

test('issue-12462: broken GitHub settings/access link is gone; docs link present', async ({
  page,
  context,
}) => {
  resetSteps();

  // The staff page requires has_course_permission_own (Owner). The raw dev user
  // ("admin" persona — no role emulation) has full owner-level access.
  await setPersona(page, context, 'admin');

  // 1. Render the staff page (render-gate; never screenshot a blank/500).
  const r = await gotoRendered(page, STAFF_URL);
  expect(r.rendered, `staff page broken: ${r.reason} (http ${r.status})`).toBe(true);

  // Wait for the hydrated React StaffTable to mount. The TanStack table renders
  // as role="grid"; the "Add users" toolbar button is also a stable anchor.
  await page.getByRole('button', { name: /Add users/i }).first().waitFor({
    state: 'visible',
    timeout: 15000,
  });
  await page.getByRole('grid').first().waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(500);
  await shot(page, 'staff-page'); // 01-staff-page.jpg

  // 2. (A) Whole rendered DOM must contain NEITHER the broken URL fragment NOR
  //        the old misleading inline anchor text. This is the core of the repro:
  //        on the buggy version both were present.
  const html = await page.content();
  expect(html, 'broken settings/access URL must be absent on master').not.toContain(
    '/settings/access',
  );
  expect(html, 'old misleading inline "GitHub access settings page" anchor must be gone').not.toMatch(
    />\s*GitHub access settings page\s*</i,
  );

  // 3. Reveal the replacement messaging: open the "Add users" modal (works even
  //    with zero existing staff). The "Learn more about GitHub access…" docs
  //    link lives at the foot of this modal.
  const addUsersBtn = page.getByRole('button', { name: /Add users/i }).first();
  await addUsersBtn.click();

  const docsLink = page.getByRole('link', { name: /Learn more about GitHub access/i });
  await docsLink.waitFor({ state: 'visible', timeout: 10000 });
  await shot(page, 'change-access-modal-docs-link'); // 02-...

  // 4. (B) The replacement link is present and points at the docs section that
  //        now carries the improved copy.
  await expect(docsLink).toBeVisible();
  const href = await docsLink.getAttribute('href');
  expect(href, 'docs link target').toBe(
    'https://docs.prairielearn.com/course/#course-staff',
  );

  // Belt-and-suspenders: the modal body itself must not reintroduce the broken link.
  const modalText = await page
    .locator('.modal.show')
    .first()
    .innerHTML()
    .catch(() => '');
  expect(modalText).not.toContain('/settings/access');
});
