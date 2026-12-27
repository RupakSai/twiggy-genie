import { defineConfig, devices } from '@playwright/test';

const existing = process.env.TWIGGY_TEST_BASE_URL;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 55_000,
  use: { baseURL: existing ?? 'http://127.0.0.1:3100', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: existing ? undefined : {
    command: 'npm run dev -- --hostname 127.0.0.1 --port 3100',
    url: 'http://127.0.0.1:3100',
    env: { TWIGGY_SIMULATION_TIME: '20:00', OPENCAGE_API_KEY: '', GEOCODER_URL: '', TWIGGY_NEXT_DIST_DIR: '.next/playwright' },
    reuseExistingServer: false,
  },
});
