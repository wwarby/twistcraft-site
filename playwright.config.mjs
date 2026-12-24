import { defineConfig, devices } from '@playwright/test';

// Not 4173: other projects' test servers use it, and reusing one would test the wrong site.
const PORT = 4791;
// `PW_ONLY=chromium,mobile-chrome npx playwright test` runs a subset (CI-less machines may lack Firefox or WebKit).
const only = process.env.PW_ONLY?.split(',');
const projects = [
  { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
  { name: 'mobile-safari', use: { ...devices['iPhone 14'] } },
  { name: 'tablet', use: { ...devices['iPad Pro 11'] } },
].filter((p) => !only || only.includes(p.name));

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'off', serviceWorkers: 'block' },
  webServer: { command: 'node tests/support/server.mjs', env: { PORT: String(PORT) }, url: `http://localhost:${PORT}/`, reuseExistingServer: false },
  projects,
});
