import { readFileSync } from 'node:fs';

import { test, expect } from '@playwright/test';
import {
  setPersona,
  gotoRendered,
  shot,
  resetSteps,
} from '@pldebug/dev-tools/journey';

// #6153 — A very large infoAssessment.json (~1000 questions, ~5000 lines) in the
// in-browser file editor. Reported symptoms: (a) the editor takes a long time to
// load, and (b) making + saving any change deletes the whole file.
//
// We render the REAL Ace editor on the large file, measure load time, then make a
// real edit and save, and assert the saved file on disk is NOT emptied/truncated.

function editUrl(): string {
  const candidates = ['/workspace/artifacts/edit_url.txt', '/tmp/edit_url.txt'];
  const hostDir = process.env.PL_ARTIFACTS_DIR?.replace(/\/screenshots$/, '') ?? '';
  if (hostDir) candidates.unshift(`${hostDir}/edit_url.txt`);
  for (const p of candidates) {
    try {
      const u = readFileSync(p, 'utf8').trim();
      if (u) return u;
    } catch {
      // try next
    }
  }
  throw new Error('could not resolve file_edit URL (setup.sh did not emit edit_url.txt)');
}

test('reproduce', async ({ page, context }) => {
  resetSteps();
  await setPersona(page, context, 'instructor');

  const url = editUrl();

  // --- 1. Load the editor on the large file and measure how long until the Ace
  //        editor is actually populated with content. ---
  const t0 = Date.now();
  const r = await gotoRendered(page, url);
  expect(r.rendered, `file editor broken: ${r.reason} (http ${r.status})`).toBe(true);

  await page.waitForSelector('#file-editor-draft .ace_editor', { timeout: 60000 });
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#file-editor-draft .ace_text-layer');
      return !!el && el.textContent != null && el.textContent.length > 0;
    },
    { timeout: 60000 },
  );
  const loadMs = Date.now() - t0;
  console.log(`[#6153] editor load (nav -> content rendered): ${loadMs} ms`);

  await shot(page, 'editor-loaded'); // 01

  const initialLen = await page.$eval(
    'input[name=file_edit_contents]',
    (el) => (el as HTMLInputElement).value.length,
  );
  console.log(`[#6153] hidden input length after load (b64): ${initialLen}`);
  expect(
    initialLen,
    'hidden input empty right after load (would save an empty file!)',
  ).toBeGreaterThan(1000);

  const saveDisabledInitially = await page.$eval(
    '#file-editor-save-button',
    (el) => (el as HTMLButtonElement).disabled,
  );
  console.log(`[#6153] save button disabled on load: ${saveDisabledInitially}`);

  // --- 2. Make a real edit (type a space at the very start) then save. ---
  await page.locator('#file-editor-draft .ace_content').click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type(' ');

  const afterEditLen = await page.$eval(
    'input[name=file_edit_contents]',
    (el) => (el as HTMLInputElement).value.length,
  );
  console.log(`[#6153] hidden input length after edit (b64): ${afterEditLen}`);
  expect(
    afterEditLen,
    'hidden input emptied after editing — the 2022 data-loss symptom',
  ).toBeGreaterThan(1000);

  await shot(page, 'after-edit'); // 02

  const saveBtn = page.locator('#file-editor-save-button');
  await expect(saveBtn).toBeEnabled({ timeout: 10000 });
  await saveBtn.click();

  await page.waitForSelector('[data-testid="save-sync-alert"]', { timeout: 60000 });
  await shot(page, 'after-save'); // 03

  // --- 3. Verify the file on disk was NOT emptied. ---
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#file-editor-draft .ace_text-layer');
      return !!el && el.textContent != null && el.textContent.length > 0;
    },
    { timeout: 60000 },
  );
  const reloadedLen = await page.$eval(
    'input[name=file_edit_contents]',
    (el) => (el as HTMLInputElement).value.length,
  );
  console.log(`[#6153] hidden input length after save+reload (b64): ${reloadedLen}`);
  await shot(page, 'after-save-reloaded'); // 04

  // THE CORE ASSERTION: after save, the file is still the full large file, not empty.
  expect(
    reloadedLen,
    'file emptied/truncated after save — DATA LOSS (#6153)',
  ).toBeGreaterThan(1000);
});
