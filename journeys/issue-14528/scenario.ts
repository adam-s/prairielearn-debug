import { execFileSync } from 'node:child_process';

import { test, expect } from '@playwright/test';
import { shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #14528: in Manual Grading, assigning an ALREADY-GRADED submission to a grader from the
// assessment-question table must mark it as requiring manual grading (so it shows in the queue).
//
//   1. a submission to the manual question exists and is GRADED (requires_manual_grading=false)
//   2. instructor assigns it to a grader via "Tag for grading -> Assign to: Grader Staff"
//   3. observe the row's "Grading status":
//        before fix -> still "Graded"          (bug)
//        after fix  -> "Requires grading"      (fixed)
//
// Run --variant before (fix reverted) then --variant after-fix (fix applied) for before/after.
//
// The manual-grading table is a client-rendered, column-virtualized TanStack grid, so we use a wide
// viewport (all columns render) and wait for the data row to hydrate before reading/screenshotting.

const BASE = process.env.PL_BASE_URL ?? 'http://localhost:3012';
// exampleCourse / SectionA: "Homework with autograded and manually graded questions" (assessment
// 16); manual file-upload question demo/fileDownloadUpload is assessment_question 197. (We use the
// file-upload question, not the markdown one, because the markdown question's pl-xss-safe element
// crashes the code-caller when rendering an arbitrary submitted file.)
const AQ_ID = 197;
const AQ_TABLE_URL = `${BASE}/pl/course_instance/1/instructor/assessment/16/manual_grading/assessment_question/${AQ_ID}`;
const QUESTION_TITLE = /File upload for manual grading/i;
// Minimal valid one-page PDF (so pl-file-preview renders without error).
const MINIMAL_PDF =
  '%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n';

function cookie(url: URL, name: string, value: string) {
  return { name, value, domain: url.hostname, path: '/' };
}

async function readGradingStatus(page: import('@playwright/test').Page): Promise<string> {
  // Status cell renders the literal text "Graded" or "Requires grading" in a <td>.
  const cell = page
    .locator('tbody tr[data-index] td')
    .filter({ hasText: /^(Graded|Requires grading)$/ })
    .first();
  await cell.scrollIntoViewIfNeeded().catch(() => {});
  return (await cell.textContent({ timeout: 15_000 }))?.trim() ?? '';
}

test('assign graded submission requires grading', async ({ page, context }) => {
  resetSteps();
  const url = new URL(BASE);
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 1000 });

  // ---- STUDENT: submit the manual question (creates a real instance question + submission) ----
  // The dev user has full access. Visiting the Homework auto-creates the assessment instance and
  // redirects to it; from there open the markdown manual question.
  await context.clearCookies();
  await page.goto(BASE + '/pl/dev_login', { waitUntil: 'domcontentloaded' });
  // Assessment 16 = "Homework with autograded and manually graded questions" (exampleCourse).
  await page.goto(BASE + '/pl/course_instance/1/assessment/16', { waitUntil: 'domcontentloaded' });
  await page.waitForURL(/\/assessment_instance\/\d+/, { timeout: 20_000 });
  const questionLink = page.getByRole('link', { name: QUESTION_TITLE }).first();
  await questionLink.waitFor({ state: 'visible', timeout: 20_000 });
  await questionLink.click();
  await page.waitForLoadState('domcontentloaded');
  await page.locator('form input[name="__variant_id"]').first().waitFor({ state: 'attached', timeout: 20_000 });
  const studentQuestionUrl = page.url();

  const csrfToken = await page.locator('form input[name="__csrf_token"]').first().inputValue();
  const variantId = await page.locator('form input[name="__variant_id"]').first().inputValue();
  const fileInputName = await page
    .locator('input[name^="_file_upload"], input[name^="_file_editor"]')
    .first()
    .getAttribute('name');
  expect(fileInputName, `manual question should expose a file field`).toBeTruthy();
  const submitResp = await page.request.post(studentQuestionUrl, {
    form: {
      __csrf_token: csrfToken,
      __variant_id: variantId,
      __action: 'save',
      [fileInputName!]: JSON.stringify([
        { name: 'ProblemSolution.pdf', contents: Buffer.from(MINIMAL_PDF, 'latin1').toString('base64') },
      ]),
    },
  });
  expect(submitResp.ok(), 'student submission POST should succeed').toBe(true);

  // ---- GRADE the submission deterministically (mirrors lib/manualGrading.sql
  //      update_instance_question_score: requires_manual_grading=false, status=complete, points). ----
  // The React grading panel POST is flaky to drive headlessly; grading directly in the DB produces
  // exactly the "already graded" state the bug needs, without touching the code under test.
  const DB = 'prairielearn_issue_14528';
  const CONTAINER = 'pl-issue-14528';
  const psql = (q: string) =>
    execFileSync(
      'docker',
      ['exec', CONTAINER, 'psql', '-h', 'localhost', '-U', 'postgres', '-d', DB, '-tAc', q],
      { encoding: 'utf8' },
    ).trim();

  psql(`
    UPDATE instance_questions iq
    SET requires_manual_grading = FALSE,
        status = 'complete',
        points = 5, manual_points = 5, score_perc = 100,
        last_grader = 1, modified_at = now()
    WHERE iq.assessment_question_id = ${AQ_ID};
  `);
  const gradedFlag = psql(
    `SELECT requires_manual_grading FROM instance_questions WHERE assessment_question_id = ${AQ_ID};`,
  );
  expect(gradedFlag, 'submission should now be graded in the DB').toBe('f');

  // ---- BEFORE-ASSIGN: the submission is GRADED ------------------------------------------------
  await page.goto(AQ_TABLE_URL, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('tbody tr[data-index]').first()).toBeVisible({ timeout: 20_000 });
  const statusBefore = await readGradingStatus(page);
  console.log('GRADING STATUS (graded, before assign):', statusBefore);
  expect(statusBefore, 'precondition: the submission is graded').toBe('Graded');
  await shot(page, 'graded-before-assign'); // 01

  // ---- ASSIGN to a grader: select the row, then Tag for grading -> Assign to: Grader Staff ----
  await page.locator('thead input[type="checkbox"], tbody tr[data-index] input[type="checkbox"]').first().check().catch(() => {});
  await page.getByRole('button', { name: /Tag for grading/i }).click();
  await page.getByText(/Assign to:\s*Grader Staff/i).click();

  // Mutation invalidates the instances query -> table refetches. Wait, then re-read.
  await page.waitForTimeout(2000);
  await page.goto(AQ_TABLE_URL, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('tbody tr[data-index]').first()).toBeVisible({ timeout: 20_000 });
  const statusAfter = await readGradingStatus(page);
  console.log('GRADING STATUS (after assign):', statusAfter);
  await shot(page, 'after-assign-grader'); // 02

  // FIXED behavior: assigning a grader re-requires grading. FAILS on --variant before.
  expect(statusAfter, 'after assigning a grader the submission should require grading').toBe(
    'Requires grading',
  );
});
