import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-2422: discrimination plot mis-numbering with ungraded questions.
//
// We seed (setup.sh) an Exam with 5 questions where the EVEN ones are ungraded
// (NULL stats). The "Difficulty vs discrimination" scatter on the instructor
// assessment statistics page must label its points with each question's REAL
// number (1..5) — NOT renumber the graded ones 1..num_graded.
//
// This scenario renders that page and reads the scatter's `data-options.labels`
// from the DOM (the exact array the client plot draws), asserting it equals the
// real question numbers. It also screenshots the rendered plot as visual evidence.

const VARIANT = process.env.PL_VARIANT ?? 'master';

test('discrimination plot numbers questions correctly with ungraded questions', async ({
  page,
  context,
}) => {
  resetSteps();

  await setPersona(page, context, 'instructor');

  // Reach the seeded assessment's statistics page. exampleCourse is course
  // instance 1 in the dev/golden DB; find our assessment by its title on the
  // instructor assessments list, then open its Statistics tab.
  const list = await gotoRendered(page, '/pl/course_instance/1/instructor/instance_admin/assessments');
  expect(list.rendered, `assessments list broken: ${list.reason} (http ${list.status})`).toBe(true);

  const row = page.getByRole('row', { name: /Issue 2422 discrimination repro/ });
  await expect(row, 'seeded assessment row not found on assessments list').toBeVisible({
    timeout: 15000,
  });
  const link = row.getByRole('link').first();
  await link.click();
  await page.waitForLoadState('domcontentloaded');

  // Navigate to the Statistics subpage for this assessment.
  const statsTab = page.getByRole('link', { name: /Statistics/i }).first();
  if (await statsTab.isVisible().catch(() => false)) {
    await statsTab.click();
    await page.waitForLoadState('domcontentloaded');
  }
  await page.waitForTimeout(500);

  // Open the "Difficulty vs discrimination" <details> so the scatter renders.
  const summary = page.getByText('Difficulty vs discrimination', { exact: false }).first();
  if (await summary.isVisible().catch(() => false)) {
    await summary.click();
    await page.waitForTimeout(800);
  }

  // Scroll the scatter into view and let it render before screenshotting.
  await page.locator('#difficultyDiscriminationScatter').scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await shot(page, `disc-plot-${VARIANT}`, { fullPage: false });

  // Read the EXACT labels the scatter is told to draw.
  const labels = await page
    .locator('#difficultyDiscriminationScatter')
    .getAttribute('data-options')
    .then((s) => (s ? (JSON.parse(s).labels as unknown[]) : null));

  // Also read the x/y data lengths to confirm all 5 questions are plotted.
  const xdata = await page
    .locator('#difficultyDiscriminationScatter')
    .getAttribute('data-xdata')
    .then((s) => (s ? (JSON.parse(s) as unknown[]) : null));

  console.log(`[issue-2422][${VARIANT}] scatter labels =`, JSON.stringify(labels));
  console.log(`[issue-2422][${VARIANT}] scatter xdata   =`, JSON.stringify(xdata));

  // EXPECTED (correct) behavior: labels are the real question numbers 1..5,
  // including the ungraded even questions. The BUG would instead renumber the
  // graded questions consecutively (e.g. ['1','2','3'] for 3 graded questions),
  // i.e. "1..num_graded".
  expect(labels, 'scatter must label all 5 questions by their real number').toEqual([
    '1',
    '2',
    '3',
    '4',
    '5',
  ]);
  expect(xdata?.length, 'scatter must plot all 5 questions').toBe(5);
});
