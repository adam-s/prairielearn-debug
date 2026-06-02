import { defineConfig, devices } from '@playwright/test';

/**
 * Host-side journey runner. Drives the warm PL container (default 127.0.0.1:3010)
 * with Chromium. Screenshots are captured explicitly via the token-optimized
 * `shot()` helper (not Playwright's auto-screenshot), so `screenshot` is off here.
 */
export default defineConfig({
  testDir: process.env.PL_JOURNEY_DIR ?? './journeys',
  testMatch: '**/scenario*.ts',
  timeout: 60_000,
  fullyParallel: false,
  reporter: [['json', { outputFile: process.env.PL_TEST_RESULT ?? 'test-result.json' }], ['list']],
  use: {
    baseURL: process.env.PL_BASE_URL ?? 'http://127.0.0.1:3010',
    headless: true,
    screenshot: 'off',
    trace: 'off',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
