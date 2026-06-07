import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-11411: "Disable rubric" button is misleading.
//
// The bug lives in the rubric editor's EMPTY-ITEMS state in the React component
// apps/prairielearn/src/components/RubricSettings.tsx: a "Disable rubric" link
// that soft-deletes the rubric (irreversible) with no confirmation, while the
// sibling footer "Delete rubric" button was already hardened with honest wording
// + a confirmation modal.
//
// The empty-state branch is a CLIENT-ONLY render reached by deleting all rubric
// rows in the editor after a rubric was saved. The authoritative empirical
// before/after evidence + the regression test therefore live in PL's own e2e
// idiom:
//   apps/prairielearn/src/tests/e2e/manualGradingRubricDisable.spec.ts
// run via ./scripts/run-pl-tests.sh --issue 11411 <that spec>
//   - on the UNFIXED worktree it captures the "Disable rubric" BEFORE screenshot
//     and fails its wording assertion (red),
//   - with the fix it captures the AFTER screenshot and passes (green).
//
// This harness scenario only render-gates the instructor surface to confirm the
// warm stack booted healthy.

test('boot health: instructor can reach manual grading area', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const r = await gotoRendered(page, '/pl/course_instance/1/instructor/instance_admin/assessments');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'instructor-assessments'); // 01-instructor-assessments.jpg
});
