/**
 * File: src/lib/freefire/uid-utils.ts
 * Kya Kam Hai (Job): Infrastructure library (freefire/uid-utils) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: FreeFireRegion, sanitizeFreeFireUid, isValidFreeFireUid, normalizeFreeFireRegion.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

const FREEFIRE_REGIONS = [
  'IND',
  'BD',
  'SG',
  'BR',
  'ID',
  'TH',
  'VN',
  'TW',
  'EU',
  'ME',
  'SAC',
  'NA',
] as const;

export type FreeFireRegion = (typeof FREEFIRE_REGIONS)[number];

export function sanitizeFreeFireUid(input: string | null | undefined): string {
  return String(input ?? '').replace(/\D/g, '').slice(0, 15);
}

export function isValidFreeFireUid(uid: string): boolean {
  return /^\d{8,15}$/.test(uid);
}

export function normalizeFreeFireRegion(region: string | null | undefined): FreeFireRegion {
  const upper = String(region ?? 'IND').trim().toUpperCase();
  if ((FREEFIRE_REGIONS as readonly string[]).includes(upper)) {
    return upper as FreeFireRegion;
  }
  return 'IND';
}
