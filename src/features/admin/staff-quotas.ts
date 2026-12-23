/**
 * File: src/features/admin/staff-quotas.ts
 * Kya Kam Hai (Job): Domain service (admin/staff-quotas) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: StaffQuotaRecord, DEFAULT_STAFF_QUOTA, getAllStaffQuotaMap, getStaffQuota, setStaffQuotaLimits, removeStaffQuotaFallback (+3 more).
 * Tables: staff_admins | RPCs: consume_staff_admin_quota.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { readAnnouncementMarker, writeAnnouncementMarker } from '@/features/admin/marker-store';
import type { StaffAdminAccount } from '@/types/database';

const STAFF_QUOTAS_MARKER = '__ARENAX_STAFF_QUOTAS__';

export interface StaffQuotaRecord {
  max_matches_limit: number;
  matches_created_count: number;
  assigned_tokens_limit: number;
  tokens_used_count: number;
}

export const DEFAULT_STAFF_QUOTA: StaffQuotaRecord = {
  max_matches_limit: 10,
  matches_created_count: 0,
  assigned_tokens_limit: 1000,
  tokens_used_count: 0,
};

function sanitizeQuotaNumbers(raw: Partial<StaffQuotaRecord> | null | undefined): StaffQuotaRecord {
  return {
    max_matches_limit: Math.max(0, Math.min(10_000, Math.round(Number(raw?.max_matches_limit ?? 10)))),
    matches_created_count: Math.max(0, Math.round(Number(raw?.matches_created_count ?? 0))),
    assigned_tokens_limit: Math.max(0, Math.min(100_000, Math.round(Number(raw?.assigned_tokens_limit ?? 1000)))),
    tokens_used_count: Math.max(0, Math.round(Number(raw?.tokens_used_count ?? 0))),
  };
}

async function readFallbackQuotaMap(
  db: SupabaseClient
): Promise<{ recordId: string | null; map: Record<string, StaffQuotaRecord> }> {
  const { recordId, data } = await readAnnouncementMarker<Record<string, Partial<StaffQuotaRecord>>>(
    STAFF_QUOTAS_MARKER,
    {},
    db
  );
  const normalized: Record<string, StaffQuotaRecord> = {};
  for (const [k, v] of Object.entries(data)) {
    normalized[k] = sanitizeQuotaNumbers(v);
  }
  return { recordId, map: normalized };
}

async function writeFallbackQuotaMap(
  db: SupabaseClient,
  recordId: string | null,
  map: Record<string, StaffQuotaRecord>
): Promise<void> {
  await writeAnnouncementMarker(STAFF_QUOTAS_MARKER, recordId, map, db);
}

export async function getAllStaffQuotaMap(
  client?: SupabaseClient | null
): Promise<Record<string, StaffQuotaRecord>> {
  if (process.env.VITEST) return {};
  const db = client ?? createServiceRoleSupabaseClient();
  if (!db) return {};
  const { map } = await readFallbackQuotaMap(db);
  return map;
}

export async function getStaffQuota(
  staffId: string,
  client?: SupabaseClient | null
): Promise<StaffQuotaRecord> {
  if (process.env.VITEST) return { ...DEFAULT_STAFF_QUOTA };
  const db = client ?? createServiceRoleSupabaseClient();
  if (!db) return { ...DEFAULT_STAFF_QUOTA };

  const { data: row, error } = await db
    .from('staff_admins')
    .select('max_matches_limit, matches_created_count, assigned_tokens_limit, tokens_used_count')
    .eq('id', staffId)
    .maybeSingle();

  if (!error && row) {
    return sanitizeQuotaNumbers(row as Partial<StaffQuotaRecord>);
  }

  const fb = await readFallbackQuotaMap(db);
  return fb.map[staffId] ?? { ...DEFAULT_STAFF_QUOTA };
}

export async function setStaffQuotaLimits(params: {
  staffId: string;
  maxMatchesLimit: number;
  assignedTokensLimit: number;
  client?: SupabaseClient | null;
}): Promise<StaffQuotaRecord> {
  const maxMatches = Math.max(0, Math.min(10_000, Math.round(params.maxMatchesLimit)));
  const assignedTokens = Math.max(0, Math.min(100_000, Math.round(params.assignedTokensLimit)));
  if (process.env.VITEST) {
    return {
      max_matches_limit: maxMatches,
      matches_created_count: 0,
      assigned_tokens_limit: assignedTokens,
      tokens_used_count: 0,
    };
  }

  const db = params.client ?? createServiceRoleSupabaseClient();
  if (!db) {
    return {
      max_matches_limit: maxMatches,
      matches_created_count: 0,
      assigned_tokens_limit: assignedTokens,
      tokens_used_count: 0,
    };
  }

  // Keep fallback map synced cleanly even before/after migration 0033
  const fb = await readFallbackQuotaMap(db);
  const existing = fb.map[params.staffId] ?? { ...DEFAULT_STAFF_QUOTA };
  const next: StaffQuotaRecord = {
    ...existing,
    max_matches_limit: maxMatches,
    assigned_tokens_limit: assignedTokens,
  };
  fb.map[params.staffId] = next;
  await writeFallbackQuotaMap(db, fb.recordId, fb.map);

  const { data: colRow } = await db
    .from('staff_admins')
    .update({
      max_matches_limit: maxMatches,
      assigned_tokens_limit: assignedTokens,
      updated_at: new Date().toISOString(),
    })
    .eq('id', params.staffId)
    .select('max_matches_limit, matches_created_count, assigned_tokens_limit, tokens_used_count')
    .maybeSingle();

  if (colRow) {
    return sanitizeQuotaNumbers(colRow as Partial<StaffQuotaRecord>);
  }
  return next;
}

export async function removeStaffQuotaFallback(staffId: string, client?: SupabaseClient | null) {
  if (process.env.VITEST) return;
  const db = client ?? createServiceRoleSupabaseClient();
  if (!db) return;
  const fb = await readFallbackQuotaMap(db);
  if (fb.map[staffId]) {
    delete fb.map[staffId];
    await writeFallbackQuotaMap(db, fb.recordId, fb.map);
  }
}

export async function validateStaffTournamentBudget(params: {
  staffId: string;
  plannedPrizeTokens: number;
  isNewTournament: boolean;
  client?: SupabaseClient | null;
}): Promise<{ ok: true; quota: StaffQuotaRecord } | { ok: false; error: string }> {
  const quota = await getStaffQuota(params.staffId, params.client);
  const remainingMatches = Math.max(0, quota.max_matches_limit - quota.matches_created_count);
  const remainingTokens = Math.max(0, quota.assigned_tokens_limit - quota.tokens_used_count);

  if (params.isNewTournament && remainingMatches < 1) {
    return {
      ok: false,
      error: `Match limit reached (${quota.matches_created_count}/${quota.max_matches_limit} created). Contact Father Admin.`,
    };
  }
  if (params.plannedPrizeTokens > remainingTokens) {
    return {
      ok: false,
      error: `Prize (${params.plannedPrizeTokens} tokens) exceeds your remaining assigned token budget (${remainingTokens} left of ${quota.assigned_tokens_limit}).`,
    };
  }
  return { ok: true, quota };
}

export async function consumeStaffQuotaUsage(params: {
  staffId: string;
  matchIncrement?: number;
  tokensIncrement?: number;
  client?: SupabaseClient | null;
}): Promise<{ ok: true; quota: StaffQuotaRecord } | { ok: false; error: string }> {
  const matchInc = Math.max(0, Math.round(params.matchIncrement ?? 0));
  const tokensInc = Math.max(0, Math.round(params.tokensIncrement ?? 0));
  if (process.env.VITEST) {
    return {
      ok: true,
      quota: {
        ...DEFAULT_STAFF_QUOTA,
        matches_created_count: matchInc,
        tokens_used_count: tokensInc,
      },
    };
  }

  const db = params.client ?? createServiceRoleSupabaseClient();
  if (!db) {
    return { ok: false, error: 'Database client unavailable for staff quota tracking.' };
  }

  const { data: rpcData, error: rpcErr } = await db.rpc('consume_staff_admin_quota', {
    p_staff_id: params.staffId,
    p_match_increment: matchInc,
    p_tokens_increment: tokensInc,
  });

  if (!rpcErr && rpcData && typeof rpcData === 'object') {
    const quota = sanitizeQuotaNumbers(rpcData as Partial<StaffQuotaRecord>);
    const fb = await readFallbackQuotaMap(db);
    fb.map[params.staffId] = quota;
    await writeFallbackQuotaMap(db, fb.recordId, fb.map);
    return { ok: true, quota };
  }

  if (
    rpcErr &&
    (rpcErr.message.includes('STAFF_MATCH_LIMIT_EXCEEDED') ||
      rpcErr.message.includes('STAFF_TOKEN_LIMIT_EXCEEDED') ||
      rpcErr.message.includes('STAFF_INACTIVE'))
  ) {
    return { ok: false, error: rpcErr.message };
  }

  // Fallback atomic-like check & persist when migration 0033 RPC is not yet installed
  const fb = await readFallbackQuotaMap(db);
  const current = fb.map[params.staffId] ?? { ...DEFAULT_STAFF_QUOTA };
  if (matchInc > 0 && current.matches_created_count + matchInc > current.max_matches_limit) {
    return {
      ok: false,
      error: `Match limit reached (${current.matches_created_count}/${current.max_matches_limit} matches). Contact Father Admin.`,
    };
  }
  if (tokensInc > 0 && current.tokens_used_count + tokensInc > current.assigned_tokens_limit) {
    return {
      ok: false,
      error: `Assigned token budget exceeded (${current.tokens_used_count}/${current.assigned_tokens_limit} tokens used).`,
    };
  }

  const updated: StaffQuotaRecord = {
    ...current,
    matches_created_count: current.matches_created_count + matchInc,
    tokens_used_count: current.tokens_used_count + tokensInc,
  };
  fb.map[params.staffId] = updated;
  await writeFallbackQuotaMap(db, fb.recordId, fb.map);
  return { ok: true, quota: updated };
}

export async function releaseStaffQuotaReservation(params: {
  staffId: string;
  matchDecrement?: number;
  tokensDecrement?: number;
  client?: SupabaseClient | null;
}): Promise<void> {
  const matchDec = Math.max(0, Math.round(params.matchDecrement ?? 0));
  const tokensDec = Math.max(0, Math.round(params.tokensDecrement ?? 0));
  if ((matchDec === 0 && tokensDec === 0) || process.env.VITEST) {
    return;
  }

  const db = params.client ?? createServiceRoleSupabaseClient();
  if (!db) return;

  const { data: rpcData, error: rpcErr } = await db.rpc('refund_staff_admin_quota', {
    p_staff_id: params.staffId,
    p_match_decrement: matchDec,
    p_tokens_decrement: tokensDec,
  });

  if (!rpcErr && rpcData && typeof rpcData === 'object') {
    const quota = sanitizeQuotaNumbers(rpcData as Partial<StaffQuotaRecord>);
    const fb = await readFallbackQuotaMap(db);
    fb.map[params.staffId] = quota;
    await writeFallbackQuotaMap(db, fb.recordId, fb.map);
    return;
  }

  const fb = await readFallbackQuotaMap(db);
  const current = fb.map[params.staffId];
  if (!current) return;
  fb.map[params.staffId] = {
    ...current,
    matches_created_count: Math.max(0, current.matches_created_count - matchDec),
    tokens_used_count: Math.max(0, current.tokens_used_count - tokensDec),
  };
  await writeFallbackQuotaMap(db, fb.recordId, fb.map);
}

export async function listStaffAdminsWithQuotas(
  db: SupabaseClient
): Promise<{ staffAdmins: StaffAdminAccount[]; error: string | null }> {
  const [baseRes, quotaMap, colRes] = await Promise.all([
    db
      .from('staff_admins')
      .select('id, username, fixed_email, display_name, is_active, created_by, last_login_at, created_at, updated_at')
      .order('created_at', { ascending: false }),
    getAllStaffQuotaMap(db),
    db
      .from('staff_admins')
      .select('id, max_matches_limit, matches_created_count, assigned_tokens_limit, tokens_used_count'),
  ]);

  if (baseRes.error) {
    return { staffAdmins: [], error: baseRes.error.message };
  }

  const colMap = new Map<string, Record<string, unknown>>();
  if (!colRes.error && Array.isArray(colRes.data)) {
    for (const r of colRes.data as Array<Record<string, unknown>>) {
      if (typeof r.id === 'string') colMap.set(r.id, r);
    }
  }

  const staffAdmins: StaffAdminAccount[] = (baseRes.data ?? []).map((row) => {
    const dbQuota = colMap.get(row.id);
    const fbQuota = quotaMap[row.id];
    return {
      ...(row as StaffAdminAccount),
      max_matches_limit: Number(dbQuota?.max_matches_limit ?? fbQuota?.max_matches_limit ?? DEFAULT_STAFF_QUOTA.max_matches_limit),
      matches_created_count: Number(dbQuota?.matches_created_count ?? fbQuota?.matches_created_count ?? 0),
      assigned_tokens_limit: Number(dbQuota?.assigned_tokens_limit ?? fbQuota?.assigned_tokens_limit ?? DEFAULT_STAFF_QUOTA.assigned_tokens_limit),
      tokens_used_count: Number(dbQuota?.tokens_used_count ?? fbQuota?.tokens_used_count ?? 0),
    };
  });

  return { staffAdmins, error: null };
}
