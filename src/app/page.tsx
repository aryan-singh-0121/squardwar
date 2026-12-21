/**
 * File: src/app/page.tsx
 * Purpose: Next.js Server Page component rendering route /.
 * Exports: RootRedirectPage.
 * Key internal imports: @/i18n/routing.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered inside [locale] layout with Next.js App Router streaming.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { permanentRedirect } from 'next/navigation';
import { routing } from '@/i18n/routing';

export default function RootRedirectPage() {
  permanentRedirect(`/${routing.defaultLocale}`);
}
