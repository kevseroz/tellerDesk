import { defineConfig, devices } from '@playwright/test';
import { baseURL } from './e2e/stack';

// Browser tests: a real Chromium clicks through the web UI, against the real API and
// database in Docker. npm run e2e (see e2e/stack.ts for where they run).
export default defineConfig({
  testDir: 'e2e',
  // One test at a time. They share one database, and the Reports page shows the whole
  // bank: two tests at once would change each other's numbers.
  workers: 1,
  // No retries: a test that fails now and then should be fixed, not hidden.
  retries: 0,
  forbidOnly: Boolean(process.env.CI), // a stray test.only must not pass in CI
  reporter: [['list'], ['html', { open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL,
    // The bank's time zone, like the API: "this month" and the dates match on any machine.
    timezoneId: 'Europe/Istanbul',
    // Kept only when a test fails: open it with npx playwright show-trace.
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
