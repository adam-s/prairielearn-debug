import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// #8859 — "Do not expose students to variants with mustache errors".
// The repro question `mustacheMissingVar` has a question.html that interpolates
// {{params.country}} / {{params.population}}, but server.py never sets them.
// Mustache (apps/.../question-servers/freeform.ts execTemplate) silently renders
// the missing variables as empty strings, so the rendered question reads
// "The capital of  has a population of  people." with NO course issue recorded.
//
// We render the actual question preview (the same HTML a student sees in an
// assessment) and capture it. BEFORE the fix: the blanked text renders and no
// "Issues" banner appears. AFTER the fix: a (non-fatal) course issue is recorded
// for the missing variables, surfaced to the instructor on the preview page.

const QID = 'issue8859_mustacheMissingVar';

test('reproduce', async ({ page, context }) => {
  resetSteps();

  // Instructor question preview renders the exact HTML a student would see.
  await setPersona(page, context, 'instructor');

  // Find the question on the course Questions table, then open its preview.
  const r0 = await gotoRendered(page, '/pl/course/1/course_admin/questions');
  expect(r0.rendered, `questions page broken: ${r0.reason} (http ${r0.status})`).toBe(true);
  await page.waitForSelector('input[aria-label^="Search by QID"]', { timeout: 20000 });
  await page.fill('input[aria-label^="Search by QID"]', QID);
  // The table row links to the question by its QID text.
  const link = page.getByRole('link', { name: QID }).first();
  await link.waitFor({ timeout: 20000 });
  await link.click();
  await page.waitForLoadState('domcontentloaded');

  // Open the preview tab if we landed on settings.
  const previewUrl = page.url().replace(/\/(settings|preview).*$/, '/preview');
  const r1 = await gotoRendered(page, previewUrl);
  expect(r1.rendered, `preview broken: ${r1.reason} (http ${r1.status})`).toBe(true);

  // Capture the rendered question body — this is what a student sees.
  await shot(page, 'student-view-question'); // 01-...

  // The bug symptom: the question text has the missing variables silently blanked,
  // so it reads "The capital of  has a population of  people." We confirm the
  // blanked rendering is present (true both before and after — the fix detects the
  // condition, it does not change the rendered text).
  const questionBody =
    (await page.locator('.question-block, .qid-block, .card-body, main').first().textContent()) ??
    '';
  const normalized = questionBody.replace(/\s+/g, ' ').trim();
  console.log('RENDERED QUESTION TEXT:', JSON.stringify(normalized));
  expect(
    /The capital of\s+has a population of\s+people/i.test(normalized),
    'expected the missing-variable text to render blanked',
  ).toBe(true);

  await shot(page, 'state'); // 02-...

  // Discriminating assertion — FAILS before the fix, PASSES after:
  // a course issue is recorded and surfaced for the missing interpolation
  // variables (unique message text, won't match the question title/QID).
  const issuePanel = page.getByText(/references variable\(s\) that do not exist/i);
  const issueRecorded = (await issuePanel.count()) > 0;
  console.log('MISSING-VARIABLE COURSE ISSUE SURFACED:', issueRecorded);
  await expect
    .poll(async () => (await issuePanel.count()) > 0, { timeout: 8000 })
    .toBe(true);
});
