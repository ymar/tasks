import { defineConfig, devices } from '@playwright/test';

// One worker against `next dev` on a fresh local D1, with the online cover lookup off. Set TASKS_TEST_REUSE=1 to use a server you started yourself.
export default defineConfig({
  testDir: 'tests',
  workers: 1,
  fullyParallel: false,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  use: { baseURL: 'http://localhost:3100', trace: 'off', ...devices['Desktop Chrome'] },
  webServer: process.env.TASKS_TEST_REUSE
    ? undefined
    : { command: 'npm run db:reset && npm run dev', url: 'http://localhost:3100', timeout: 120_000, reuseExistingServer: false, env: { COVER_LOOKUP: 'off' } },
});
