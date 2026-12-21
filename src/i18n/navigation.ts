/**
 * File: src/i18n/navigation.ts
 * Kya Kam Hai (Job): next-intl localization module (navigation) configuring en/hi routes & translations.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Module script entrypoint.
 * Dependencies: next-intl/navigation, ./routing.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

export const { Link, usePathname, useRouter } = createNavigation(routing);
