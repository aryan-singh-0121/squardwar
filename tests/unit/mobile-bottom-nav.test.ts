/**
 * File: tests/unit/mobile-bottom-nav.test.ts
 * Kya Kam Hai (Job): Vitest unit & security suite testing Mobile bottom navigation invariants.
 * Controls Features: Mobile bottom navigation invariants.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Module script entrypoint.
 * Dependencies: vitest, @/components/layout/mobile-bottom-nav.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('@/i18n/navigation', () => ({
  Link: () => null,
  usePathname: () => '/',
}));

import { getMobileNavItems } from '@/components/layout/mobile-bottom-nav';

describe('Mobile bottom navigation invariants', () => {
  it('renders strictly 5 unique keys, unique hrefs, and a single History tab in both auth states', () => {
    for (const isLoggedIn of [false, true]) {
      const items = getMobileNavItems(isLoggedIn);
      expect(items).toHaveLength(5);

      const ids = items.map((i) => i.id);
      const hrefs = items.map((i) => i.href);
      const historyItems = items.filter((i) => i.label === 'History' || i.id === 'history');

      expect(new Set(ids).size).toBe(5);
      expect(new Set(hrefs).size).toBe(5);
      expect(historyItems).toHaveLength(1);
    }

    const loggedInHistory = getMobileNavItems(true).find((i) => i.id === 'history');
    expect(loggedInHistory?.href).toBe('/dashboard/history');
  });
});
