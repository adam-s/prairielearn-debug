import * as fs from 'fs';
import * as path from 'path';

import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// #2334: the instructor Access page's legacy access-rules table omits the
// showClosedAssessment / showClosedAssessmentScore settings. We open that table
// for exampleCourse's `exam/activeAccessRestriction` (a rule sets
// showClosedAssessment:false) and assert the setting is/ isn't shown.
//
// setup.sh wrote the assessment id to the shared artifacts mount. PL_ARTIFACTS_DIR
// points at <artifacts>/screenshots[variant], so the id file is one dir up.

function readAssessmentId(): string {
  const shotsDir = process.env.PL_ARTIFACTS_DIR ?? '/tmp';
  const candidates = [
    path.join(shotsDir, '..', 'assessment_id.txt'),
    path.join(shotsDir, '..', '..', 'assessment_id.txt'),
  ];
  for (const c of candidates) {
    try {
      const v = fs.readFileSync(c, 'utf-8').trim();
      if (v) return v;
    } catch {
      /* keep looking */
    }
  }
  throw new Error(`assessment_id.txt not found near ${shotsDir} (setup.sh did not run?)`);
}

test('reproduce — Access page shows showClosedAssessment', async ({ page, context }) => {
  resetSteps();

  await setPersona(page, context, 'instructor');

  const assessmentId = readAssessmentId();
  const accessUrl = `/pl/course_instance/1/instructor/assessment/${assessmentId}/access`;

  const r = await gotoRendered(page, accessUrl);
  expect(r.rendered, `Access page broken: ${r.reason} (http ${r.status})`).toBe(true);

  // Render-gate on the subject itself: the access-rules table must have drawn.
  await page.waitForSelector('table[aria-label="Access rules"]', { timeout: 10_000 });

  await shot(page, 'access-table', { fullPage: true }); // 01-access-table.jpg

  // The fix adds a column/cell labelled "Show closed assessment". On the broken
  // build this header is absent → assertion fails (true repro). After the fix it
  // is present → passes.
  const header = page.locator('table[aria-label="Access rules"] thead', {
    hasText: 'Show closed assessment',
  });
  const headerCount = await header.count();
  // eslint-disable-next-line no-console
  console.log(`[#2334] "Show closed assessment" header present: ${headerCount > 0}`);

  await expect(
    header,
    'Access-rules table should have a "Show closed assessment" column',
  ).toHaveCount(1);
});
