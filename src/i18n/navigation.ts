/**
 * File: src/i18n/navigation.ts
 * Purpose: next-intl internationalization module (navigation.ts) configuring en/hi locale routing & helpers.
 * Directives: module entrypoint.
 * Imports: next-intl/navigation, ./routing.
 * Hooks: useRouter, usePathname.
 * Scope: Imported across localized App Router pages, navigation links, and src/proxy.ts middleware.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

export const { Link, usePathname, useRouter } = createNavigation(routing);
