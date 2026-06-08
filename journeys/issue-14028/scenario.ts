import { test, expect } from '@playwright/test';
import { setPersona, gotoRendered, shot, resetSteps } from '@pldebug/dev-tools/journey';

// Issue #14028 — the v1 AI-question-generation context-embeddings store removal
// deletes a rendered admin control: the "Resync context documents" button on the
// Administrator -> Settings "LLM" card. This scenario render-gates on the LLM card
// and captures it as the before/after evidence surface.
//
// The card only renders when showAiSettings is true:
//   isEnterprise() && config.aiQuestionGenerationOpenAiApiKey && ...Organization
// (the harness writes /PrairieLearn/config.json with dummy values + isEnterprise:true).
//
// VARIANT meaning here:
//   default (no --variant): the BASE state (administratorSettings.* reverted) — the
//     Resync button MUST be present.
//   --variant after-fix: the patched state — the Resync button MUST be gone, the
//     dev-mode Benchmark button still present.
// run-journey.sh encodes the variant into PL_ARTIFACTS_DIR (…/screenshots-after-fix),
// so the assertion flips off that.
const ARTIFACTS = process.env.PL_ARTIFACTS_DIR ?? '/tmp/prairielearn-debug/issue-14028';
const IS_AFTER = ARTIFACTS.includes('after-fix');

test('admin LLM card — resync button before/after', async ({ page, context }) => {
  resetSteps();

  // dev_login user (dev@example.com) is the site administrator in this DB.
  await setPersona(page, context, 'admin');

  const r = await gotoRendered(page, '/pl/administrator/settings');
  expect(r.rendered, `settings page broken: ${r.reason} (http ${r.status})`).toBe(true);

  // Render-gate on the LLM card actually being in the DOM before capturing.
  const llmCard = page
    .locator('.card', { has: page.locator('.card-header', { hasText: /^LLM$/ }) })
    .first();
  await expect(llmCard, 'LLM card must be present (enterprise + AI config gating)').toBeVisible();

  const resyncBtn = page.getByRole('button', { name: 'Resync context documents' });
  const benchmarkBtn = page.getByRole('button', { name: 'Benchmark question generation' });

  if (IS_AFTER) {
    // FIX: resync gone, benchmark (devMode) still there.
    await expect(resyncBtn, 'resync button must be GONE after the fix').toHaveCount(0);
    await expect(benchmarkBtn, 'benchmark button must remain').toBeVisible();
  } else {
    // BASE: resync present (the dead control we are removing).
    await expect(resyncBtn, 'resync button must be PRESENT on base').toBeVisible();
  }

  // Capture the LLM card element itself (the surface that changes), plus a
  // viewport shot for context.
  const name = IS_AFTER ? 'llm-card-after' : 'llm-card-before';
  await llmCard.scrollIntoViewIfNeeded();
  await llmCard.screenshot({ path: `${ARTIFACTS}/${name}.png` });
  await shot(page, name);
});
