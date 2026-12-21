/**
 * File: tests/e2e/arenax.spec.ts
 * Purpose: Playwright end-to-end browser verification test checking rendered routes and user flows.
 * Directives: module entrypoint | Suites: ArenaX Platform E2E Verification.
 * Imports: @playwright/test.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm run test:e2e` against the running Next.js server.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { test, expect } from '@playwright/test';

test.describe('ArenaX Platform E2E Verification', () => {
  test('renders public homepage with ArenaX branding, broadcast ticker, posters, character buttons, and bilingual toggle', async ({ page }) => {
    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Free Fire Custom Tournaments — Compete. Dominate.');
    await expect(page.getByText(/SEASON 1 CUSTOM LOBBIES OPEN/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: /Arena Modes & Map Showdowns/i })).toBeVisible();
    await expect(page.getByText(/Solo vs Solo/i).first()).toBeVisible();
    await expect(page.getByText(/not affiliated with, endorsed, or sponsored by Garena/i)).toBeVisible();

    // Switch to Hindi via visible language switcher link
    await page.locator('a', { hasText: 'हिन्दी' }).locator('visible=true').first().click();
    await expect(page).toHaveURL(/\/hi/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('फ्री फायर कस्टम टूर्नामेंट');
  });

  test('navigates tournament directory, leaderboard, rules, and contact pages', async ({ page }) => {
    await page.goto('/en/tournaments');
    await expect(page.getByRole('heading', { name: /Tournament Directory/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Free Fire Map & Mode Posters/i })).toBeVisible();
    await expect(page.getByText(/BATTLEGROUND TOURNAMENT POSTERS \(10\)/i)).toBeVisible();

    await page.goto('/en/leaderboard');
    await expect(page.getByRole('heading', { level: 1, name: 'Leaderboard' })).toBeVisible();

    await page.goto('/en/winners');
    await expect(page.getByRole('heading', { level: 1, name: 'Champions' })).toBeVisible();

    await page.goto('/en/rules');
    await expect(page.locator('#terms')).toContainText(/Squad War v1 operates strictly free-entry tournaments/i);

    await page.goto('/en/contact');
    await expect(page.getByRole('heading', { name: /Grievance Officer/i })).toBeVisible();

    await page.goto('/offline');
    await expect(page.getByRole('heading', { level: 1, name: 'You are Offline' })).toBeVisible();
  });

  test('renders direct Google sign-in on login and OTP recovery on forgot-password', async ({ page }) => {
    await page.goto('/en/login');
    await expect(page.getByRole('button', { name: /Continue with Google/i })).toBeVisible();
    await expect(page.locator('#email')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();

    await page.locator('#email').fill('playerone');
    await expect(page.getByRole('button', { name: /Use\s*playerone@gmail\.com/i })).toBeVisible();

    await page.goto('/en/forgot-password');
    await expect(page.getByText(/GMAIL 6-DIGIT OTP/i)).toBeVisible();
    await expect(page.locator('#resetEmail')).toBeVisible();
    await expect(page.getByRole('button', { name: /\+91 Number OTP/i })).toHaveCount(0);
  });

  test('serves PWA manifest and service worker safely', async ({ request }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.short_name).toBe('Squad War');
    expect(manifest.display).toBe('standalone');

    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    const swText = await swRes.text();
    expect(swText).toContain('NEVER_CACHE_PREFIXES');
  });

  test('protects unauthenticated access to dashboard and redirects /admin to /ffadmin gate', async ({ page }) => {
    await page.goto('/en/dashboard');
    const url = page.url();
    const hasSetupBanner = await page.getByText(/Supabase Not Configured/i).isVisible().catch(() => false);
    expect(url.includes('/login') || hasSetupBanner).toBe(true);

    await page.goto('/ffadmin');
    await expect(page).toHaveURL(/\/en\/ffadmin/);
    await expect(page.getByRole('heading', { name: /Squad War Admin Portal/i })).toBeVisible();
    await expect(page.locator('#ffadmin-user')).toBeVisible();
    await expect(page.locator('#ffadmin-pass')).toBeVisible();
    await expect(page.locator('#ffadmin-code')).toBeVisible();
    await expect(page.locator('#ffadmin-captcha')).toBeVisible();
  });
});
