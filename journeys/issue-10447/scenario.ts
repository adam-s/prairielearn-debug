import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-10447 (Inconsistent headings): render the instructor Grading Job page and
// capture its heading structure. The page has three cards; before the fix only the
// first ("Grading Job N") was a semantic heading, while "Downloads" and "Job Output"
// were plain <div class="card-header"> text (invisible to screen-reader heading nav).
//
// The grading-job route only serves External grading jobs, which need a grader host
// this stack lacks. So the orchestration (run-grading-job-shot.sh) does:
//   1. golden reset
//   2. MODE=grade  -> instructor previews + grades demo/calculation (internal job id 1)
//   3. psql: flip job 1 to External + set S3 keys (open the gated path; the heading
//      bug lives in the render logic the path reaches, not the gate)
//   4. MODE=shoot  -> navigate to the grading-job page, dump heading outline, screenshot
// Run step 4 once on the baseline (before) and once with the fix (after).

const BASE = process.env.PL_BASE_URL ?? 'http://localhost:3011';
const MODE = process.env.MODE ?? 'shoot';

async function headingOutline(page: import('@playwright/test').Page) {
  return await page.evaluate(() =>
    Array.from(document.querySelectorAll('main h1, main h2, main h3, main h4, main h5, main h6'))
      .map((el) => `${el.tagName.toLowerCase()}: ${(el.textContent ?? '').trim()}`)
      .filter((s) => s.length > 4),
  );
}

test('grading job page heading structure', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  if (MODE === 'grade') {
    // Preview an internally-graded demo question and grade it (=> a grading job).
    const preview = await gotoRendered(page, '/pl/course/1/question/46/preview'); // demo/calculation
    expect(preview.rendered, `preview broken: ${preview.reason} (http ${preview.status})`).toBe(true);

    const numberInput = page
      .locator('input[type="text"][name^="c"], .pl-number-input input')
      .first();
    await numberInput.waitFor({ state: 'visible', timeout: 15000 });
    await numberInput.fill('1');

    await page
      .getByRole('button', { name: /Save & grade|Save and grade|Grade/i })
      .first()
      .click();

    // Wait for grading to finish (the "Submission info" button appears once graded).
    await page.getByRole('button', { name: 'Submission info' }).first().waitFor({ timeout: 30000 });
    return;
  }

  // MODE === 'shoot': navigate to the grading-job page and capture evidence.
  const gradingJobUrl = process.env.GRADING_JOB_URL ?? '/pl/course/1/grading_job/1';
  const gj = await gotoRendered(page, BASE + gradingJobUrl);
  expect(gj.rendered, `grading job page broken: ${gj.reason} (http ${gj.status})`).toBe(true);

  const outline = await headingOutline(page);
  // eslint-disable-next-line no-console
  console.log('HEADING_OUTLINE ' + JSON.stringify(outline));

  const shotName = process.env.SHOT_NAME ?? 'grading-job-page';
  await shot(page, shotName);
  await shot(page, `${shotName}-full`, { fullPage: true });

  const h1Count = await page.locator('main h1').count();
  expect(h1Count, 'exactly one h1').toBe(1);
});
