/**
 * File: src/i18n/routing.ts
 * Kya Kam Hai (Job): next-intl localization module (routing) configuring en/hi routes & translations.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: routing.
 * Dependencies: next-intl/routing.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: ['en', 'hi'],
  defaultLocale: 'en',
  localePrefix: 'always',
  alternateLinks: false,
  localeCookie: false,
});
