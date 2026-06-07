import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Boot-validation / render-gate for the instructor assessment downloads page.
// The actual bug lives in generated CSV *content* (the `Submitted answer` column
// embeds the file `_files` blob), which is verified empirically via PL's own
// vitest regression test (instructorAssessmentDownloads.test.ts) — the smallest
// layer that exhibits the bug. This scenario only confirms the stack is warm and
// the downloads surface renders.

test('downloads page renders', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');
  const r = await gotoRendered(page, '/pl/course_instance/1/instructor/instance_admin/assessments');
  expect(r.rendered, `page broken: ${r.reason} (http ${r.status})`).toBe(true);
  await shot(page, 'assessments-list');
});
