/**
 * File: src/lib/freefire/profile-lock.ts
 * Kya Kam Hai (Job): Infrastructure library (freefire/profile-lock) shared across middleware, APIs & SSR.
 * Controls Features: One-time initial Free Fire UID bind & verified 7-day Profile Edit UID change cooldown.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: FF_UID_CHANGE_COOLDOWN_DAYS, FF_UID_CHANGE_COOLDOWN_MS, FreeFireUidChangeWindow, getFreeFireUidChangeWindow, clampFreeFireLevel, normalizeFreeFireNickname, findExistingFreeFireUidOwner, LockVerifiedUidResult, lockVerifiedFreeFireUidOnProfile.
 * Tables: profiles.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';
import {
  FF_UID_CHANGE_COOLDOWN_DAYS,
  FF_UID_CHANGE_COOLDOWN_MS,
  getFreeFireUidChangeWindow,
  isValidFreeFireUid,
  sanitizeFreeFireUid,
  type FreeFireUidChangeWindow,
} from '@/lib/freefire/uid-utils';

export {
  FF_UID_CHANGE_COOLDOWN_DAYS,
  FF_UID_CHANGE_COOLDOWN_MS,
  getFreeFireUidChangeWindow,
  type FreeFireUidChangeWindow,
};

interface ProfilesQueryClient {
  from: (table: 'profiles') => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => Promise<{ data: Record<string, unknown> | null; error: { message?: string } | null }>;
      };
    };
    update?: (patch: Record<string, unknown>) => {
      eq: (column: string, value: string) => {
        select: (columns?: string) => {
          single: () => Promise<{ data: Record<string, unknown> | null; error: { message?: string } | null }>;
        };
      };
    };
  };
}

export function clampFreeFireLevel(level: number | null | undefined): number | null {
  if (typeof level !== 'number' || !Number.isFinite(level) || level < 1) {
    return null;
  }
  return Math.min(200, Math.round(level));
}

export function normalizeFreeFireNickname(nickname: string | null | undefined): string {
  return String(nickname ?? '').trim().slice(0, 40);
}

/**
 * Checks if any other Squad War profile already owns this Free Fire UID.
 * Safe against partial test mocks by verifying string `id` before returning.
 */
export async function findExistingFreeFireUidOwner(
  client: unknown,
  rawUid: string,
  excludeUserId: string
): Promise<string | null> {
  const uid = sanitizeFreeFireUid(rawUid);
  if (!isValidFreeFireUid(uid)) return null;

  const typedClient = client as ProfilesQueryClient;
  const { data } = await typedClient
    .from('profiles')
    .select('id')
    .eq('freefire_uid', uid)
    .maybeSingle();

  const ownerId = data && typeof data.id === 'string' ? data.id : null;
  if (ownerId && ownerId !== excludeUserId) {
    return ownerId;
  }
  return null;
}

export type LockVerifiedUidResult =
  | {
      locked: true;
      uid: string;
      nickname: string;
      level: number | null;
      profile: Record<string, unknown> | null;
    }
  | {
      locked: false;
      status: 400 | 403 | 409 | 500;
      code: 'INVALID_UID_OR_NICK' | 'UID_ALREADY_LOCKED' | 'UID_ALREADY_IN_USE' | 'PROFILE_LOCKED' | 'LOCK_FAILED';
      error: string;
    };

/**
 * Atomically binds a verified Free Fire UID + IGN + level once per account.
 * Relies on DB unique index `idx_profiles_freefire_uid_unique` and immutable
 * trigger `prevent_locked_profile_mutation` so concurrent races cannot swap UIDs.
 */
export async function lockVerifiedFreeFireUidOnProfile(params: {
  supabase: unknown;
  userId: string;
  uid: string;
  nickname: string;
  level?: number | null;
}): Promise<LockVerifiedUidResult> {
  const cleanUid = sanitizeFreeFireUid(params.uid);
  const cleanNickname = normalizeFreeFireNickname(params.nickname);
  const safeLevel = clampFreeFireLevel(params.level);

  if (!isValidFreeFireUid(cleanUid) || cleanNickname.length < 2) {
    return {
      locked: false,
      status: 400,
      code: 'INVALID_UID_OR_NICK',
      error: 'Valid 8-15 digit Free Fire UID and in-game nickname are required to lock account.',
    };
  }

  const updatePayload: Record<string, unknown> = {
    freefire_uid: cleanUid,
    game_nickname: cleanNickname,
  };
  if (safeLevel !== null) {
    updatePayload.ff_level = safeLevel;
  }

  const typedClient = params.supabase as ProfilesQueryClient;
  const profilesTable = typedClient.from('profiles');
  if (typeof profilesTable.update !== 'function') {
    return {
      locked: false,
      status: 500,
      code: 'LOCK_FAILED',
      error: 'Unable to persist verified Free Fire UID on profile.',
    };
  }

  const { data, error } = await profilesTable
    .update(updatePayload)
    .eq('id', params.userId)
    .select('*')
    .single();

  if (error) {
    const msg = error.message ?? 'Could not lock verified Free Fire UID.';
    if (/23505|unique|duplicate/i.test(msg)) {
      return {
        locked: false,
        status: 409,
        code: 'UID_ALREADY_IN_USE',
        error: 'This Free Fire UID is already locked to another Squad War account.',
      };
    }
    if (/UID_ALREADY_LOCKED/i.test(msg)) {
      return {
        locked: false,
        status: 403,
        code: 'UID_ALREADY_LOCKED',
        error: 'Your account already has a permanent Free Fire UID locked.',
      };
    }
    if (/PROFILE_LOCKED/i.test(msg)) {
      return {
        locked: false,
        status: 403,
        code: 'PROFILE_LOCKED',
        error: msg,
      };
    }
    return {
      locked: false,
      status: 400,
      code: 'LOCK_FAILED',
      error: msg,
    };
  }

  revalidatePublicTag(userSessionTag(params.userId));
  return {
    locked: true,
    uid: cleanUid,
    nickname: cleanNickname,
    level: safeLevel,
    profile: data ?? null,
  };
}
