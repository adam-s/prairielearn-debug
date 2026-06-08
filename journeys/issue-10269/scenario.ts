import { test, expect } from '@playwright/test';
import {
  setPersona,
  gotoRendered,
  shot,
  resetSteps,
} from '@pldebug/dev-tools/journey';

// Issue #10269 — the local-dev placeholder for a missing shared question.
// setup.sh has already synced a repro course (REPRO 10269) whose single
// assessment references @missing-course/qFoo (producing course not present),
// inserting a placeholder `questions` row. We open the instructor course-admin
// "Questions" list and screenshot it. The placeholder's qid is NULL on base and
// `@missing-course/qFoo` after the fix.
//
// The repro course is whatever course_id sync assigned after exampleCourse(id=1).
// We discover it by opening the course list and clicking into "REPRO 10269".

test('reproduce', async ({ page, context }) => {
  resetSteps();

  await setPersona(page, context, 'instructor');

  // Land on the global course list, then enter the repro course.
  const home = await gotoRendered(page, '/pl/');
  expect(home.rendered, `home broken: ${home.reason} (http ${home.status})`).toBe(true);
  await shot(page, 'starting-point');

  // Open the repro course's "Questions" page. Try course_id 2 first (exampleCourse
  // is 1, repro is synced after it); fall back to clicking the link by name.
  let qpage = await gotoRendered(page, '/pl/course/2/course_admin/questions');
  if (!qpage.rendered) {
    await gotoRendered(page, '/pl/');
    await page.getByRole('link', { name: /REPRO 10269|Issue 10269 repro/ }).first().click();
    await page.waitForLoadState('domcontentloaded');
    await page.getByRole('link', { name: /Questions/i }).first().click();
    await page.waitForLoadState('domcontentloaded');
    qpage = { rendered: true, reason: '', status: 200 } as any;
  }

  // Render-gate: the questions table must be present (not a 500/blank).
  await page.waitForSelector('table, [data-testid="questions-table"], .card', { timeout: 15000 });
  await shot(page, 'questions-list');

  // Also capture the full page body text so we can assert what the qid renders as.
  const bodyText = await page.locator('body').innerText();
  console.log('QUESTIONS_PAGE_HAS_MISSING_QID:', bodyText.includes('@missing-course/qFoo'));
});
