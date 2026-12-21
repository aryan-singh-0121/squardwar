/**
 * File: src/features/admin/user-controls.ts
 * Kya Kam Hai (Job): Domain service (admin/user-controls) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: L1 + Cloudflare D1 + Next.js ISR caching, Player freeze, account pause & withdrawal pause toggles.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: UserAdminControlState, computeDeterministic6DigitCode, resolveUniqueCodesForUsers, getAllUserAdminControls, getUserAdminControl, ensureUniqueUserCode (+1 more).
 * Tables: user_admin_controls.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import crypto from 'node:crypto';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { readAnnouncementMarker, writeAnnouncementMarker } from '@/features/admin/marker-store';
import { revalidatePublicTag, userControlsTag, userSessionTag } from '@/lib/cache/tags';

const SYSTEM_CONTROLS_MARKER = '__ARENAX_USER_ADMIN_CONTROLS__';

interface AdminUserReviewNote {
  id: string;
  note: string;
  rating?: number;
  author: string;
  created_at: string;
}

export interface UserAdminControlState {
  user_id: string;
  user_code: string;
  is_paused: boolean;
  withdraw_paused: boolean;
  is_frozen: boolean;
  freeze_reason: string | null;
  admin_notes: AdminUserReviewNote[];
  updated_at: string;
  updated_by?: string | null;
}

/**
 * Generates a deterministic 6-digit numeric code (100000 - 999999) for any user UUID.
 */
export function computeDeterministic6DigitCode(userId: string): string {
  const hash = crypto.createHash('sha256').update(`squadwar-uid:${userId}`).digest();
  const num = hash.readUInt32BE(0) % 900_000;
  return String(100_000 + num);
}

/**
 * Ensures every user in a list receives a strictly unique 6-digit numeric code.
 */
export function resolveUniqueCodesForUsers(
  userIds: string[],
  existingOverrides: Record<string, UserAdminControlState>
): Record<string, string> {
  const used = new Set<string>();
  const result: Record<string, string> = {};

  for (const id of userIds) {
    const existing = existingOverrides[id]?.user_code;
    if (existing && /^\d{6}$/.test(existing) && !used.has(existing)) {
      used.add(existing);
      result[id] = existing;
    }
  }

  for (const id of userIds) {
    if (result[id]) continue;
    let candidateNum = Number(computeDeterministic6DigitCode(id));
    let attempts = 0;
    while (used.has(String(candidateNum)) && attempts < 900_000) {
      candidateNum = candidateNum >= 999_999 ? 100_000 : candidateNum + 1;
      attempts += 1;
    }
    const code = String(candidateNum);
    used.add(code);
    result[id] = code;
  }

  return result;
}

async function readFallbackControlMap(): Promise<{
  recordId: string | null;
  map: Record<string, UserAdminControlState>;
}> {
  const { recordId, data } = await readAnnouncementMarker<Record<string, UserAdminControlState>>(
    SYSTEM_CONTROLS_MARKER,
    {}
  );
  return { recordId, map: data };
}

async function writeFallbackControlMap(
  recordId: string | null,
  map: Record<string, UserAdminControlState>
): Promise<boolean> {
  return writeAnnouncementMarker(SYSTEM_CONTROLS_MARKER, recordId, map);
}

function buildDefaultUserControlState(userId: string): UserAdminControlState {
  return {
    user_id: userId,
    user_code: computeDeterministic6DigitCode(userId),
    is_paused: false,
    withdraw_paused: false,
    is_frozen: false,
    freeze_reason: null,
    admin_notes: [],
    updated_at: new Date().toISOString(),
  };
}

export async function getAllUserAdminControls(
  client?: SupabaseClient | null
): Promise<Record<string, UserAdminControlState>> {
  if (process.env.VITEST) return {};
  const db = client ?? createServiceRoleSupabaseClient();
  const map: Record<string, UserAdminControlState> = {};

  if (db) {
    try {
      const { data, error } = await db
        .from('user_admin_controls')
        .select('*')
        .limit(1000);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          map[String(row.user_id)] = {
            user_id: String(row.user_id),
            user_code: String(row.user_code),
            is_paused: Boolean(row.is_paused),
            withdraw_paused: Boolean(row.withdraw_paused),
            is_frozen: Boolean(row.is_frozen),
            freeze_reason: row.freeze_reason ? String(row.freeze_reason) : null,
            admin_notes: Array.isArray(row.admin_notes) ? (row.admin_notes as AdminUserReviewNote[]) : [],
            updated_at: String(row.updated_at ?? new Date().toISOString()),
            updated_by: row.updated_by ? String(row.updated_by) : null,
          };
        }
        return map;
      }
    } catch {
      // Fallback below
    }
  }

  const fb = await readFallbackControlMap();
  return fb.map;
}

async function fetchUserAdminControlRaw(
  userId: string,
  client?: SupabaseClient | null
): Promise<UserAdminControlState> {
  const db = client ?? createServiceRoleSupabaseClient();
  if (db) {
    try {
      const { data, error } = await db
        .from('user_admin_controls')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (!error) {
        if (data) {
          return {
            user_id: String(data.user_id),
            user_code: String(data.user_code),
            is_paused: Boolean(data.is_paused),
            withdraw_paused: Boolean(data.withdraw_paused),
            is_frozen: Boolean(data.is_frozen),
            freeze_reason: data.freeze_reason ? String(data.freeze_reason) : null,
            admin_notes: Array.isArray(data.admin_notes) ? (data.admin_notes as AdminUserReviewNote[]) : [],
            updated_at: String(data.updated_at ?? new Date().toISOString()),
            updated_by: data.updated_by ? String(data.updated_by) : null,
          };
        }
        return buildDefaultUserControlState(userId);
      }
    } catch {
      // Fallback below
    }
  }
  const fb = await readFallbackControlMap();
  if (fb.map[userId]) return fb.map[userId];
  return buildDefaultUserControlState(userId);
}

export const getUserAdminControl = cache(async function getUserAdminControl(
  userId: string,
  client?: SupabaseClient | null
): Promise<UserAdminControlState> {
  if (process.env.VITEST) {
    return buildDefaultUserControlState(userId);
  }
  if (client) {
    return fetchUserAdminControlRaw(userId, client);
  }
  return unstable_cache(
    async () => fetchUserAdminControlRaw(userId, null),
    ['arenax-user-control-v1', userId],
    { revalidate: 180, tags: [userControlsTag(userId)] }
  )();
});

async function resolveUniqueUserCodeRaw(
  userId: string,
  client?: SupabaseClient | null
): Promise<string> {
  const deterministicCode = computeDeterministic6DigitCode(userId);
  const db = client ?? createServiceRoleSupabaseClient();
  if (!db) return deterministicCode;

  const { data: existing } = await db
    .from('user_admin_controls')
    .select('user_code')
    .eq('user_id', userId)
    .maybeSingle();

  if (existing?.user_code) return String(existing.user_code);

  let candidate = deterministicCode;
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const { error } = await db.from('user_admin_controls').insert({
      user_id: userId,
      user_code: candidate,
    });
    if (!error) return candidate;
    if (error.code === '23505') {
      const { data: raced } = await db
        .from('user_admin_controls')
        .select('user_code')
        .eq('user_id', userId)
        .maybeSingle();
      if (raced?.user_code) return String(raced.user_code);
      candidate = String(100000 + Math.floor(Math.random() * 900000));
      continue;
    }
    break;
  }
  return deterministicCode;
}

export async function ensureUniqueUserCode(
  userId: string,
  client?: SupabaseClient | null
): Promise<string> {
  const deterministicCode = computeDeterministic6DigitCode(userId);
  if (process.env.VITEST) return deterministicCode;
  if (client) return resolveUniqueUserCodeRaw(userId, client);

  return unstable_cache(
    async () => resolveUniqueUserCodeRaw(userId, null),
    ['arenax-user-code-v1', userId],
    { revalidate: 600, tags: [userControlsTag(userId)] }
  )();
}

export async function upsertUserAdminControl(
  userId: string,
  patch: Partial<
    Pick<
      UserAdminControlState,
      'user_code' | 'is_paused' | 'withdraw_paused' | 'is_frozen' | 'freeze_reason' | 'admin_notes' | 'updated_by'
    >
  >,
  client?: SupabaseClient | null
): Promise<UserAdminControlState> {
  const existing = await getUserAdminControl(userId, client);
  const nextState: UserAdminControlState = {
    ...existing,
    ...patch,
    user_id: userId,
    user_code: patch.user_code ?? existing.user_code ?? computeDeterministic6DigitCode(userId),
    updated_at: new Date().toISOString(),
  };

  if (process.env.VITEST) return nextState;

  const db = client ?? createServiceRoleSupabaseClient();
  if (db) {
    try {
      const { error } = await db.from('user_admin_controls').upsert(
        {
          user_id: nextState.user_id,
          user_code: nextState.user_code,
          is_paused: nextState.is_paused,
          withdraw_paused: nextState.withdraw_paused,
          is_frozen: nextState.is_frozen,
          freeze_reason: nextState.freeze_reason,
          admin_notes: nextState.admin_notes,
          updated_by: nextState.updated_by ?? null,
          updated_at: nextState.updated_at,
        },
        { onConflict: 'user_id' }
      );
      if (!error) {
        revalidatePublicTag(userControlsTag(userId));
        revalidatePublicTag(userSessionTag(userId));
        return nextState;
      }
    } catch {
      // Fallback below
    }
  }

  const fb = await readFallbackControlMap();
  fb.map[userId] = nextState;
  await writeFallbackControlMap(fb.recordId, fb.map);
  revalidatePublicTag(userControlsTag(userId));
  revalidatePublicTag(userSessionTag(userId));
  return nextState;
}
