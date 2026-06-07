import fs from 'node:fs';
import { test } from '@playwright/test';
import { shot, resetSteps } from '@pldebug/dev-tools/journey';

// Render the captured server HTML of the closed, password-protected exam for
// before (buggy) and after-fix into screenshots. Assets are served from the
// warm app via a <base> tag so CSS resolves.
const BASE = process.env.PL_BASE_URL ?? 'http://127.0.0.1:3012';
const HTML_DIR = process.env.HTML_DIR ?? '/tmp/prairielearn-debug/issue-2491/html';

test('render-before-after', async ({ page }) => {
  resetSteps();
  for (const variant of ['before', 'after-fix']) {
    const file = `${HTML_DIR}/${variant}-closed-instance.html`;
    if (!fs.existsSync(file)) continue;
    let html = fs.readFileSync(file, 'utf8');
    // Inject a <base> so relative /assets and /node_modules URLs resolve to the warm app.
    html = html.replace(/<head>/i, `<head><base href="${BASE}/">`);
    await page.setContent(html, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);
    await shot(page, `${variant}-closed-rendered`, { fullPage: true });
  }
});
