/**
 * File: src/lib/utilities/username.ts
 * Purpose: Core library utility (utilities) providing security, caching, external API, or validation primitives.
 * Exports: isLegacyAutoUsername, pickPreferredUsernameSource, buildBaseUsernameFromName, allocateUnique...
 * DB tables: profiles.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

const LEGACY_AUTO_HEX_SUFFIX_RE = /_[0-9a-f]{5,8}$/i;
const HAS_DIGIT_RE = /\d/;
const MAX_BASE_USERNAME_LEN = 20;

function stripLegacyHexTail(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(LEGACY_AUTO_HEX_SUFFIX_RE);
  if (match && HAS_DIGIT_RE.test(match[0])) {
    return trimmed.slice(0, trimmed.length - match[0].length);
  }
  return trimmed;
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[%_\\]/g, '\\$&');
}

function truncateAtWordBoundary(value: string, maxLen: number): string {
  if (value.length <= maxLen) return value.replace(/_+$/g, '');
  const slice = value.slice(0, maxLen);
  const lastUnderscore = slice.lastIndexOf('_');
  if (lastUnderscore >= 8) {
    return slice.slice(0, lastUnderscore).replace(/_+$/g, '');
  }
  return slice.replace(/_+$/g, '');
}

function extractCleanBase(rawInput: string): string {
  const raw = rawInput.trim();
  if (!raw) return '';

  const localPart = raw.includes('@') ? raw.split('@')[0] ?? raw : raw;
  const withoutHex = stripLegacyHexTail(localPart);

  const ascii = withoutHex
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');

  if (!ascii) return '';

  // Remove noisy 4+ digit email/phone runs (e.g. ag7829496 -> ag) while keeping short tags like 99 or 998
  const cleanedSegments = ascii
    .split('_')
    .map((seg) => seg.replace(/\d{4,}/g, ''))
    .filter((seg) => Boolean(seg) && !/^\d{3,}$/.test(seg));

  let candidate = cleanedSegments.join('_').replace(/^_+|_+$/g, '').replace(/_+/g, '_');
  const letterCount = candidate.replace(/[^a-z]/g, '').length;

  // For short handles like "ag7829496@gmail.com" (only 2 letters), keep 2 leading digits ("ag78")
  if (letterCount < 3) {
    const rawLetters = ascii.replace(/[^a-z]/g, '');
    const rawDigits = ascii.replace(/[^0-9]/g, '');
    if (rawLetters.length >= 2) {
      const compactLetters = rawLetters.slice(0, 12);
      const twoDigits = rawDigits.slice(0, 2);
      candidate = compactLetters.length + twoDigits.length >= 3 ? `${compactLetters}${twoDigits}` : compactLetters;
    }
  }

  const finalLetterCount = candidate.replace(/[^a-z]/g, '').length;
  if (finalLetterCount < 2) return '';

  const trimmed = truncateAtWordBoundary(candidate, MAX_BASE_USERNAME_LEN);
  return trimmed.length >= 3 ? trimmed : '';
}

export function isLegacyAutoUsername(username: string): boolean {
  const trimmed = username.trim();
  if (!trimmed) return true;
  const hexMatch = trimmed.match(LEGACY_AUTO_HEX_SUFFIX_RE);
  if (hexMatch && HAS_DIGIT_RE.test(hexMatch[0])) {
    return true;
  }
  return /^[a-z]{1,2}\d{4,}(?:_[a-z0-9]+)?$/i.test(trimmed) || /^\d{4,}(?:_[a-z0-9]+)?$/i.test(trimmed);
}

export function pickPreferredUsernameSource(candidates: Array<string | null | undefined>): string {
  for (const candidate of candidates) {
    const base = extractCleanBase(candidate ?? '');
    if (base && base !== 'player') {
      return candidate!.trim();
    }
  }
  return 'player';
}

export function buildBaseUsernameFromName(fullName: string, emailFallback?: string): string {
  const primary = extractCleanBase(fullName);
  if (primary) return primary;

  if (emailFallback) {
    const fromEmail = extractCleanBase(emailFallback);
    if (fromEmail) return fromEmail;
  }

  return 'player';
}

export async function allocateUniqueUsername(
  db: SupabaseClient,
  fullName: string,
  excludeUserId?: string,
  emailFallback?: string
): Promise<string> {
  const base = buildBaseUsernameFromName(fullName, emailFallback);
  const { data } = await db
    .from('profiles')
    .select('id, username')
    .ilike('username', `${escapeIlikePattern(base)}%`)
    .limit(200);

  const taken = new Set(
    (data ?? [])
      .filter((row) => !excludeUserId || row.id !== excludeUserId)
      .map((row) => String(row.username ?? '').toLowerCase())
  );

  if (!taken.has(base)) return base;

  for (let i = 1; i <= 99; i += 1) {
    const candidate = `${base.slice(0, 24)}_${i}`;
    if (!taken.has(candidate)) return candidate;
  }

  for (let attempt = 0; attempt < 25; attempt += 1) {
    const suffix = Math.floor(100 + Math.random() * 900);
    const candidate = `${base.slice(0, 22)}_${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }

  const fallbackDigits = Math.floor(1000 + Math.random() * 9000);
  return `${base.slice(0, 20)}_${fallbackDigits}`;
}

export function normalizePhoneNumberInput(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s()-]/g, '');
  if (!cleaned) return null;
  if (/^[6-9][0-9]{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^91[6-9][0-9]{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^\+[1-9][0-9]{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}
