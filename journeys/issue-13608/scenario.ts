import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-13608 — the instructor Issues page 500s (ZodError) when an issue is tied
// to a soft-deleted assessment whose assessment_set_id is NULL (no resolvable
// label/color). setup.sh has seeded exactly that row. We open the course-level
// Issues page and capture the result.
//
//   BEFORE fix → page returns HTTP 500 (ZodError) → rendered:false, screenshot
//                shows the PrairieLearn error page. The assertion below FAILS.
//   AFTER  fix → page renders with the issue shown as "Unknown assessment",
//                links hidden. The assertion PASSES.

test('reproduce issue-13608: Issues page with a deleted-assessment issue', async ({
  page,
  context,
}) => {
  resetSteps();

  // Instructor (course Editor) — the role that views the course Issues page.
  await setPersona(page, context, 'instructor');

  // Course-level Issues page (the one the issue reporter opened).
  const r = await gotoRendered(page, '/pl/course/1/course_admin/issues');

  // Capture whatever we got — broken (500 error page) before the fix, the
  // working issues list after. shot() works on an error page too.
  await shot(page, 'issues-page', { fullPage: true });

  // Pull the visible body text for the log so the failure is legible even
  // without opening the screenshot.
  const bodyText = (await page.evaluate(() => document.body?.innerText ?? '')).slice(0, 400);
  console.log(`[issue-13608] status=${r.status} rendered=${r.rendered} reason=${r.reason ?? '-'}`);
  console.log(`[issue-13608] body[0..400]=${JSON.stringify(bodyText)}`);

  // The bug: the page does not render (HTTP 500 ZodError). This assertion FAILS
  // on the before-fix run (the repro) and PASSES on --variant after-fix.
  expect(
    r.rendered,
    `Issues page broke: ${r.reason} (http ${r.status}). Expected it to render.`,
  ).toBe(true);

  // After the fix, the deleted assessment should appear as a neutral fallback
  // ("Unknown assessment") rather than a resolvable badge/link.
  await expect(page.getByText('Unknown assessment').first()).toBeVisible();
});
