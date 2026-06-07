import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-5084: the instructor file browser can delete files but not folders.
// BEFORE the fix: directory rows render only the folder name — no Delete control.
// AFTER the fix: directory rows render a Delete button mirroring the file idiom.
//
// We drive the editable testCourse (course id 2; the example course id 1 is
// read-only so it shows no edit/delete controls at all). The course_admin file
// browser root lists both files (infoCourse.json, README.md) and folders
// (clientFilesCourse, serverFilesCourse, courseInstances, questions, elements).

const FILE_BROWSER = '/pl/course/2/course_admin/file_view';

test('folder delete control', async ({ page, context }) => {
  resetSteps();

  // Course Editor (the file browser needs has_course_permission_edit).
  await setPersona(page, context, 'instructor');

  const r = await gotoRendered(page, FILE_BROWSER);
  expect(r.rendered, `file browser broke: ${r.reason} (http ${r.status})`).toBe(true);

  // Confirm we are on the editable course: a FILE row must have a Delete button.
  // (If this is missing, we're on a read-only course and the repro is invalid.)
  const fileDeleteButtons = page.locator('button[data-testid="delete-file-button"]');
  await expect(fileDeleteButtons.first()).toBeVisible();

  await shot(page, 'file-browser'); // 01: full listing (files + folders)

  // The DIRECTORY row for clientFilesCourse. Folder rows show an fa-folder icon
  // and a link to the folder; locate that row by its folder link text.
  const dirRow = page.locator('tr', {
    has: page.locator('i.fa-folder'),
  }).filter({ hasText: 'clientFilesCourse' });
  await expect(dirRow, 'clientFilesCourse folder row should exist').toHaveCount(1);

  // Screenshot the folder row region for the before/after comparison.
  await dirRow.scrollIntoViewIfNeeded();
  await shot(page, 'folder-row');

  // The CORE assertion. Folder delete control = a delete button inside the
  // directory row. BEFORE the fix this count is 0 (the bug). AFTER the fix it
  // is 1. We assert the FIXED expectation so this scenario is RED before and
  // GREEN after.
  const dirDeleteButton = dirRow.locator('button[data-testid="delete-directory-button"]');
  await expect(
    dirDeleteButton,
    'folder row should expose a delete control (issue-5084)',
  ).toHaveCount(1);

  // Open the confirmation popover and screenshot it (proves confirmation + the
  // delete_file action wired to the folder path).
  await dirDeleteButton.click();
  const popover = page.locator('.popover');
  await expect(popover).toBeVisible();
  await expect(popover).toContainText('clientFilesCourse');
  await shot(page, 'folder-delete-confirm');
});
