import { defineConfig, devices } from '@playwright/test';

const externalUrl = process.env.MULTIENDSTACK_APP_URL || process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalUrl || 'http://localhost:4173';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  retries: 0,
  reporter: [['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'] } },
  ],
  webServer: externalUrl
    ? undefined
    : {
        command: 'pnpm dev --port 4173 --strictPort',
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
      },
});
