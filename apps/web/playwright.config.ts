import { defineConfig, devices } from '@playwright/test';

const WEB_URL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: WEB_URL, trace: 'retain-on-failure', locale: 'es-AR' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // La API y la DB (con seed) las levanta quien corre los tests (en CI, el job e2e).
  webServer: process.env.E2E_NO_WEBSERVER
    ? undefined
    : {
        command: 'pnpm build && pnpm start',
        url: WEB_URL,
        reuseExistingServer: !process.env.CI,
        timeout: 240_000,
      },
});
