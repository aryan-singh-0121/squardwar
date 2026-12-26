/**
 * File: src/lib/freefire/uid-utils.ts
 * Kya Kam Hai (Job): Infrastructure library (freefire/uid-utils) shared across middleware, APIs & SSR.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: FreeFireRegion, sanitizeFreeFireUid, isValidFreeFireUid, normalizeFreeFireRegion, FF_UID_CHANGE_COOLDOWN_DAYS, FF_UID_CHANGE_COOLDOWN_MS, FreeFireUidChangeWindow, getFreeFireUidChangeWindow.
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

export const FF_UID_CHANGE_COOLDOWN_DAYS = 7;
export const FF_UID_CHANGE_COOLDOWN_MS = FF_UID_CHANGE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;

export interface FreeFireUidChangeWindow {
  canChange: boolean;
  cooldownActive: boolean;
  lastChangedAt: string | null;
  nextChangeAt: string | null;
  remainingMs: number;
  remainingLabel: string | null;
}

function formatRemainingCooldownLabel(remainingMs: number): string {
  const safeMs = Math.max(60_000, remainingMs);
  const totalMinutes = Math.ceil(safeMs / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  if (days >= 1) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours >= 1) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${Math.max(1, minutes)}m`;
}

/**
 * Computes whether an account can change its bound Free Fire UID in Profile Edit.
 * Initial empty-profile bind sets `canChange = true`; once changed, a 7-day lock applies.
 */
export function getFreeFireUidChangeWindow(
  ffUidUpdatedAt: string | null | undefined,
  currentUid?: string | null,
  nowMs: number = Date.now()
): FreeFireUidChangeWindow {
  const cleanCurrentUid = sanitizeFreeFireUid(currentUid);
  if (!cleanCurrentUid || !ffUidUpdatedAt) {
    return {
      canChange: true,
      cooldownActive: false,
      lastChangedAt: null,
      nextChangeAt: null,
      remainingMs: 0,
      remainingLabel: null,
    };
  }

  const parsedMs = Date.parse(ffUidUpdatedAt);
  if (!Number.isFinite(parsedMs)) {
    return {
      canChange: true,
      cooldownActive: false,
      lastChangedAt: null,
      nextChangeAt: null,
      remainingMs: 0,
      remainingLabel: null,
    };
  }

  const nextMs = parsedMs + FF_UID_CHANGE_COOLDOWN_MS;
  if (nowMs >= nextMs) {
    return {
      canChange: true,
      cooldownActive: false,
      lastChangedAt: new Date(parsedMs).toISOString(),
      nextChangeAt: null,
      remainingMs: 0,
      remainingLabel: null,
    };
  }

  const remainingMs = nextMs - nowMs;
  return {
    canChange: false,
    cooldownActive: true,
    lastChangedAt: new Date(parsedMs).toISOString(),
    nextChangeAt: new Date(nextMs).toISOString(),
    remainingMs,
    remainingLabel: formatRemainingCooldownLabel(remainingMs),
  };
}
