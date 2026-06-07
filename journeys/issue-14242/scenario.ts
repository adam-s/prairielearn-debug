import { readFileSync } from 'node:fs';

import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-14242: a publicly-shared assessment in a NON-publicly-shared course
// instance. The public assessment questions page should render (the assessment is
// shared) but currently 404s, because authzPublicCourseOrInstance.tsx enforces
// CI-level public sharing for ALL public CI routes.
//
// Ids are seeded by setup.sh and handed over via the mounted artifacts dir.
const ids = JSON.parse(
  readFileSync(`${process.env.PL_ARTIFACTS_DIR}/../ids.json`, 'utf8'),
) as {
  course_id: string;
  course_instance_id: string;
  assessment_id: string;
  assessment_tid: string;
};

const VARIANT = process.env.PL_VARIANT ?? 'before';

const assessmentQuestionsUrl = `/pl/public/course_instance/${ids.course_instance_id}/assessment/${ids.assessment_id}/questions`;
const ciAssessmentsUrl = `/pl/public/course_instance/${ids.course_instance_id}/assessments`;

test('public assessment questions page in a private course instance', async ({ page, context }) => {
  resetSteps();

  // Log in (admin) so authn_user is populated, then visit the PUBLIC link.
  await setPersona(page, context, 'admin');

  // ---- The bug surface: assessment IS shared, CI is NOT shared ----
  const r = await gotoRendered(page, assessmentQuestionsUrl);
  console.log(
    `[scenario ${VARIANT}] assessment-questions GET ${assessmentQuestionsUrl} -> http ${r.status} rendered=${r.rendered} reason=${r.reason ?? ''}`,
  );
  await shot(page, `${VARIANT}-assessment-questions`); // 01

  // ---- Sibling: the CI-level /assessments list. CI is NOT shared, so this
  //      SHOULD 404 in both before and after (it would leak the full list). ----
  const rList = await gotoRendered(page, ciAssessmentsUrl);
  console.log(
    `[scenario ${VARIANT}] ci-assessments  GET ${ciAssessmentsUrl} -> http ${rList.status} rendered=${rList.rendered} reason=${rList.reason ?? ''}`,
  );
  await shot(page, `${VARIANT}-ci-assessments-list`); // 02

  if (VARIANT === 'after') {
    // After the fix: the shared assessment's questions page renders.
    expect(
      r.rendered,
      `expected public assessment questions to render after fix, got http ${r.status} (${r.reason})`,
    ).toBe(true);
    expect(r.status, 'assessment questions should be 200 after fix').toBe(200);
    // The public assessment questions page renders (title + the questions table heading).
    await expect(page).toHaveTitle(/Questions/i);
    expect(await page.locator('text=Collection').count(), 'questions table rendered').toBeGreaterThan(
      0,
    );
  } else {
    // Before the fix: the page 404s — THIS is the reported bug.
    expect(
      r.rendered,
      `BUG REPRO: expected the public assessment questions page to 404 before fix; got http ${r.status}`,
    ).toBe(false);
    expect(r.status, 'reported bug: assessment questions 404s before fix').toBe(404);
  }

  // The CI-level list page must 404 in BOTH variants (CI is not shared).
  expect(rList.status, 'CI-level /assessments must stay 404 when CI is private').toBe(404);
});
