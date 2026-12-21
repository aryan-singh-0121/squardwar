/**
 * File: tests/unit/app-download-popup-visibility.test.ts
 * Purpose: Vitest automated unit & regression test suite validating Bottom app download popup visibility rules.
 * Directives: module entrypoint | Suites: Bottom app download popup visibility rules.
 * Key internal imports: @/components/layout/pwa-register.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Executed via `npm test` / CI to verify security rules, caching, validation, and regressions.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { describe, expect, it } from 'vitest';
import {
  hasClientAuthCookie,
  shouldShowAppDownloadPopup,
} from '@/components/layout/pwa-register';

describe('Bottom app download popup visibility rules', () => {
  it('shows bottom app download popup only for signed-out visitors on non-auth/admin routes', () => {
    expect(
      shouldShowAppDownloadPopup({
        isLoggedIn: false,
        hasAuthCookie: false,
        hasDeferredPrompt: true,
        dismissed: false,
        hideOnAuthOrAdmin: false,
      })
    ).toBe(true);
  });

  it('hides bottom app download popup when the user is logged in or has an active auth cookie', () => {
    expect(
      shouldShowAppDownloadPopup({
        isLoggedIn: true,
        hasAuthCookie: false,
        hasDeferredPrompt: true,
        dismissed: false,
        hideOnAuthOrAdmin: false,
      })
    ).toBe(false);

    expect(
      shouldShowAppDownloadPopup({
        isLoggedIn: false,
        hasAuthCookie: true,
        hasDeferredPrompt: true,
        dismissed: false,
        hideOnAuthOrAdmin: false,
      })
    ).toBe(false);
  });

  it('detects Supabase and admin auth cookies accurately', () => {
    expect(hasClientAuthCookie('')).toBe(false);
    expect(hasClientAuthCookie('ax_theme=amber; NEXT_LOCALE=en')).toBe(false);
    expect(hasClientAuthCookie('NEXT_LOCALE=en; sb-btinerkkyjdlgkkwzqvt-auth-token=abc')).toBe(true);
    expect(hasClientAuthCookie('arenax_ffadmin_session=xyz')).toBe(true);
  });
});
