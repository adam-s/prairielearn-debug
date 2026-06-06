import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue 14680: a UNIQUE short name (TID) is wrongly suffixed with `_2` when only the
// LONG name (title) collides with an existing assessment. We drive the real instructor
// "Add assessment" flow in the example course (setup.sh flips example_course=false to
// enable it) with a DUPLICATE TITLE + a UNIQUE SHORT NAME, then screenshot the
// assessments list — its TID column renders the resulting short name, which is the bug.
//   before fix: TID column shows `myhw_2`   (wrong — the title clash leaked onto it)
//   after fix:  TID column shows `myhw`     (correct — a unique TID is left alone)

const ASSESSMENTS = '/pl/course_instance/1/instructor/instance_admin/assessments';
const DUP_TITLE = 'Question templates'; // already exists in the example course (SectionA)
const UNIQUE_AID = 'myhw'; // unique short name; must be left unchanged

test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  // assessments list before adding — render-gate, then capture the starting point
  let r = await gotoRendered(page, ASSESSMENTS);
  expect(r.rendered, `assessments page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'assessments-before'); // → 01

  // open the Add-assessment modal
  await page.getByRole('button', { name: 'Add assessment' }).click();
  const modal = page.locator('#createAssessmentModal');
  await modal.waitFor({ state: 'visible' });

  // duplicate TITLE + unique SHORT NAME
  await modal.locator('#title').fill(DUP_TITLE);
  await modal.locator('#aid').fill(UNIQUE_AID);
  await modal.locator('#type').selectOption('Homework');
  await modal.locator('#set').selectOption({ index: 0 });
  await shot(page, 'create-modal-filled'); // → 02 (the inputs that trigger the bug)

  // submit — the editor runs a sync server job, then redirects to the new assessment
  await Promise.all([
    page.waitForURL(/\/assessment\/\d+\/questions/, { timeout: 90000 }),
    modal.locator('button[type="submit"]').click(),
  ]);

  // back to the list; the TID column shows the resulting short name (the evidence)
  r = await gotoRendered(page, ASSESSMENTS);
  expect(r.rendered, `assessments page broken after add: ${r.reason}`).toBe(true);
  await shot(page, 'assessments-after'); // → 03 (TID column: myhw vs myhw_2)

  // Assertion documents pass/fail: an EXACT `myhw` TID cell is visible only after the
  // fix; before the fix the cell reads `myhw_2`, so this fails (red repro). Screenshots
  // are captured above either way.
  await expect(page.getByRole('cell', { name: UNIQUE_AID, exact: true })).toBeVisible();
});
