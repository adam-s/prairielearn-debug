import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-9471 is a SCHEMA-CLEANUP task: drop the unused file_edits.did_save and
// file_edits.did_sync columns. There is no UI surface and no runtime behavior to
// reproduce — the columns have zero readers/writers (see reproduction.md STEP 0).
//
// The real RED→GREEN proof is PL's OWN migration test (run via run-pl-tests.sh):
//   apps/prairielearn/src/migrations/20260607153243_file_edits__did_save__did_sync__drop.test.ts
//   - RED on base (migration absent → afterMigration: columns still present)
//   - GREEN with migration (columns dropped)
// plus the schema-consistency backstops database.test.ts + db-types.test.ts.
//
// This scenario render-gates the course-admin area (which hosts the file editor —
// the lone runtime consumer of the file_edits table) to confirm the app is healthy
// after dropping the columns. NOTE: the file-editor page itself returns 403 unless
// the course is a git-backed editable repo (a fixture gate unrelated to this drop);
// the full file_edits read/write/soft-delete path is already exercised green by
// PL's own fileEditor.test.ts (1318 tests) against a proper git course. Here we
// just confirm the course area renders post-drop.

test('course-admin area still renders after dropping the columns', async ({ page, context }) => {
  resetSteps();

  await setPersona(page, context, 'instructor');

  const r = await gotoRendered(page, '/pl/course/1/course_admin/settings');
  expect(r.rendered, `course admin broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'course-admin-healthy'); // → 01-course-admin-healthy.png
});
