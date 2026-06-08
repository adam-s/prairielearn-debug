import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// issue-963 — user-facing evidence for the new sync warning.
//
// The worktree's exampleCourse has a demo assessment ("Out-of-range access demo")
// whose allowAccess endDate (2500-01-01) is AFTER its course instance's access
// endDate (2400-05-13). setup.sh re-syncs the course so the DB reflects it.
//
// With the FIX, the assessment carries a sync warning that PL renders on the
// instructor Assessments page as a yellow warning triangle (SyncProblemButton,
// type=warning) whose popover holds the warning text. On BASE there is no such
// icon for this assessment.
//
// We render-gate on the assessments table actually showing the demo row, then
// (when present) open the warning popover to capture the real warning text.
//
// The variant is selected by PL_963_VARIANT: 'before' (base code, expect NO
// warning) or 'after' (fixed code, expect the warning). Either way we capture the
// assessments page; in 'after' we also capture the popover text.

const VARIANT = process.env.PL_963_VARIANT ?? 'after';
const ASSESSMENTS_URL = '/pl/course_instance/1/instructor/instance_admin/assessments';
const DEMO_TITLE = 'Out-of-range access demo';
const WARNING_RE = /access rule date range is outside the course instance/i;

test(`issue-963 sync-warning on Assessments page (${VARIANT})`, async ({ page, context }) => {
  resetSteps();

  // Wide viewport so the warning popover (a non-wrapping <pre>) renders its full
  // text without being clipped at the page edge.
  await page.setViewportSize({ width: 1680, height: 900 });

  await setPersona(page, context, 'instructor');

  const r = await gotoRendered(page, ASSESSMENTS_URL);
  expect(r.rendered, `assessments page broken: ${r.reason} (http ${r.status})`).toBe(true);

  // Render-gate: the demo assessment row must actually be present.
  const demoRow = page.locator('tr', { hasText: DEMO_TITLE }).first();
  await expect(demoRow, 'demo assessment row must be rendered').toBeVisible({ timeout: 15000 });

  // The warning button is a SyncProblemButton (warning) — a yellow triangle.
  const warnIcon = demoRow.locator('i.fa-exclamation-triangle.text-warning');

  if (VARIANT === 'after') {
    // Fix present: the warning icon must be drawn on the demo row.
    await expect(warnIcon, 'sync-warning triangle must be drawn for the demo row').toBeVisible({
      timeout: 15000,
    });
    // Scroll the demo row toward the top so a wide popover has room to render fully.
    await demoRow.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await shot(page, 'after-assessments-with-warning', { fullPage: true });
    await shot(page, 'after-demo-row-with-warning');

    // Open the popover to render the real warning text, then screenshot it.
    const warnButton = demoRow.locator('button[data-bs-toggle="popover"]');
    await warnButton.click();
    const popover = page.locator('.popover');
    await expect(popover, 'warning popover must render').toBeVisible({ timeout: 10000 });
    await expect(popover).toContainText(WARNING_RE);
    // The popover body is a non-wrapping <pre>; allow it to wrap so the FULL
    // (real, app-rendered) warning sentence is visible in the screenshot. This is
    // a browser-only display tweak — it does not alter PL source or the warning.
    await page.addStyleTag({
      content: '.popover{max-width:560px!important} .popover pre{white-space:pre-wrap!important}',
    });
    await page.waitForTimeout(300);
    await shot(page, 'after-warning-popover-text', { fullPage: true, maxWidth: 1680 });

    // Assert the exact user-facing text is present and complete.
    const popoverText = (await popover.innerText()).trim();
    expect(popoverText, 'popover must contain the new warning text').toMatch(WARNING_RE);
    expect(popoverText, 'popover must contain the full second sentence').toMatch(
      /Students will be unable to access the assessment outside the course instance dates/i,
    );
  } else {
    // Base: there must be NO warning triangle on the demo row.
    await expect(warnIcon, 'no sync-warning triangle expected on base').toHaveCount(0);
    // Scroll the demo row into view so the before/after pair frames the same row.
    await demoRow.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await shot(page, 'before-assessments-no-warning', { fullPage: true });
    await shot(page, 'before-demo-row-no-warning');
  }
});
