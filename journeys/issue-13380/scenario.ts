// issue #13380 — "Improve reliability when git push fails".
//
// This bug is at the editor/lib layer, so the empirical reproduction is PL's own
// vitest harness, not a browser journey (smallest sufficient layer). See:
//   - apps/prairielearn/src/tests/pushFailure.test.ts       (RED on base, GREEN with fix)
//   - apps/prairielearn/src/tests/pushFailureRender.test.ts (before/after edit-error message)
//
// The before/after screenshots of the real edit-error page were rendered from the
// production `EditError` component HTML captured by pushFailureRender.test.ts:
//   /tmp/prairielearn-debug/issue-13380/screenshots/edit-error-01-BEFORE-save_failed.png
//   /tmp/prairielearn-debug/issue-13380/screenshots/edit-error-02-AFTER-push_failed.png
//
// This Playwright scenario is intentionally a render-gate smoke check only — the
// failure surface (edit-error page) requires a course with a failing git remote,
// which is far cheaper to exercise via the vitest fixture above than to stage in a
// live browser journey.
import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

test('smoke: instructor course page renders', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course_instance/1/instructor');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'starting-point');
});
