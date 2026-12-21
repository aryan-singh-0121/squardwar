/**
 * File: playwright.config.ts
 * Purpose: Tooling & framework configuration file (playwright.config.ts) controlling build/test/lint behavior.
 * Exports: default export.
 * Imports: @playwright/test.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Loaded automatically by Next.js, Vitest, Playwright, or ESLint CLI.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  workers: 4,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: {
    command: 'npm run start',
    url: 'http://127.0.0.1:3000/en',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
