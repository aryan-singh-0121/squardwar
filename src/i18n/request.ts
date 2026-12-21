/**
 * File: src/i18n/request.ts
 * Kya Kam Hai (Job): next-intl localization module (request) configuring en/hi routes & translations.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: default.
 * Dependencies: next-intl/server, ./routing.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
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
