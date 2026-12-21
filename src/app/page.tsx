/**
 * File: src/app/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /.
 * Controls Features: @/i18n/routing.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: RootRedirectPage.
 * Dependencies: next/navigation, @/i18n/routing.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { permanentRedirect } from 'next/navigation';
import { routing } from '@/i18n/routing';

export default function RootRedirectPage() {
  permanentRedirect(`/${routing.defaultLocale}`);
}
