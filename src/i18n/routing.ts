/**
 * File: src/i18n/routing.ts
 * Purpose: next-intl internationalization module (routing.ts) configuring en/hi locale routing & helpers.
 * Exports: routing.
 * Imports: next-intl/routing.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Imported across localized App Router pages, navigation links, and src/proxy.ts middleware.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['en', 'hi'],
  defaultLocale: 'en',
  localePrefix: 'always',
  alternateLinks: false,
  localeCookie: false,
});
