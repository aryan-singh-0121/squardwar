/**
 * File: src/i18n/request.ts
 * Purpose: next-intl internationalization module (request.ts) configuring en/hi locale routing & helpers.
 * Exports: default export.
 * Imports: next-intl/server, ./routing.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Imported across localized App Router pages, navigation links, and src/proxy.ts middleware.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

export default getRequestConfig(async ({ requestLocale }) => {
  let locale = await requestLocale;

  if (!locale || !routing.locales.includes(locale as 'en' | 'hi')) {
    locale = routing.defaultLocale;
  }

  return {
    locale,
    messages: (await import(`./messages/${locale}.json`)).default,
  };
});
