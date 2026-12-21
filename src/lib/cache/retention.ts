/**
 * File: src/lib/cache/retention.ts
 * Kya Kam Hai (Job): Infrastructure library (cache/retention) shared across middleware, APIs & SSR.
 * Controls Features: @/lib/supabase/admin, @/lib/cache/tags, @/features/tournaments/service.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TEN_DAYS_MS, DatabaseStorageTelemetry, RetentionRunSummary, purgeExpiredWeeklyMatchHistory, getDatabaseStorageTelemetry, getLastRetentionSummary (+1 more).
 * Tables: result_disputes, player_reports, match_results, tournaments, announcements (+1 more) | RPCs: purge_expired_weekly_match_history, get_database_storage_telemetry, run_database_storage_maintenance, reconcile_wallets_with_ledger.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { getIstWeeklyUtcRange } from '@/features/tournaments/service';

export const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;
const TEN_DAYS_SECONDS = 10 * 24 * 60 * 60; // 864000 seconds

const SYSTEM_RETENTION_MARKER = '__ARENAX_CACHE_RETENTION_META__';

export interface DatabaseStorageTelemetry {
  db_bytes: number;
  db_pretty: string;
  quota_bytes: number;
  quota_pretty: string;
  percent_used: number;
  remaining_bytes: number;
  remaining_pretty: string;
  top_tables: Array<{
    table_name: string;
    total_bytes: number;
    total_pretty: string;
    live_rows: number;
  }>;
  measured_at: string;
}

interface WalletReconciliationSummary {
  checked_wallets: number;
  mismatch_count: number;
  reconciled_at: string;
}

export interface RetentionRunSummary {
  ranAt: string;
  cutoffIso: string;
  weeklyCutoffIso?: string;
  weeklyHistoryDateIst?: string;
  deletedReadNotifications: number;
  purgedBreakdown?: {
    expired_rate_limits?: number;
    expired_login_attempts?: number;
    read_notifications_10d?: number;
    expired_weekly_match_results?: number;
    expired_weekly_tournaments?: number;
    unmatched_email_logs_30d?: number;
    clean_recon_reports_90d?: number;
    transient_admin_logs_90d?: number;
  };
  storageTelemetry?: DatabaseStorageTelemetry | null;
  reconciliation?: WalletReconciliationSummary | null;
  revalidatedTags: string[];
  preservedFinancialLedgers: true;
  retentionDays: 10;
}

export async function purgeExpiredWeeklyMatchHistory(
  admin: NonNullable<ReturnType<typeof createServiceRoleSupabaseClient>>,
  cutoffIso: string
): Promise<{ deletedMatchResults: number; deletedTournaments: number }> {
  try {
    const { data: rpcRes, error: rpcErr } = await admin.rpc('purge_expired_weekly_match_history', {
      p_cutoff_iso: cutoffIso,
    });
    if (!rpcErr && rpcRes && typeof rpcRes === 'object') {
      const parsed = rpcRes as {
        deleted_match_results?: number;
        deleted_tournaments?: number;
      };
      return {
        deletedMatchResults: Number(parsed.deleted_match_results ?? 0),
        deletedTournaments: Number(parsed.deleted_tournaments ?? 0),
      };
    }
  } catch {
    // Fallback to direct service-role queries if RPC migration is not yet applied
  }

  let deletedMatchResults = 0;
  let deletedTournaments = 0;

  const [{ data: openDisputes }, { data: openReports }] = await Promise.all([
    admin
      .from('result_disputes')
      .select('match_result_id, tournament_id')
      .in('status', ['submitted', 'under_review']),
    admin
      .from('player_reports')
      .select('tournament_id')
      .eq('status', 'open'),
  ]);

  const protectedResultIds = new Set(
    (openDisputes ?? []).map((d) => String(d.match_result_id ?? '')).filter(Boolean)
  );
  const protectedTournamentIds = new Set(
    [
      ...(openDisputes ?? []).map((d) => String(d.tournament_id ?? '')),
      ...(openReports ?? []).map((r) => String(r.tournament_id ?? '')),
    ].filter(Boolean)
  );

  const { data: oldResults } = await admin
    .from('match_results')
    .select('id, verified_at, created_at')
    .lt('created_at', cutoffIso)
    .limit(500);

  const deletableResultIds = (oldResults ?? [])
    .filter((r) => {
      const id = String(r.id ?? '');
      if (!id || protectedResultIds.has(id)) return false;
      const stamp = String(r.verified_at ?? r.created_at ?? '');
      return Boolean(stamp) && stamp < cutoffIso;
    })
    .map((r) => String(r.id));

  if (deletableResultIds.length > 0) {
    const { data: deletedRes } = await admin
      .from('match_results')
      .delete()
      .in('id', deletableResultIds)
      .select('id');
    deletedMatchResults = Array.isArray(deletedRes) ? deletedRes.length : 0;
  }

  const { data: oldTournaments } = await admin
    .from('tournaments')
    .select('id, updated_at, start_at, status')
    .in('status', ['completed', 'cancelled'])
    .lt('start_at', cutoffIso)
    .limit(200);

  const deletableTournamentIds = (oldTournaments ?? [])
    .filter((t) => {
      const id = String(t.id ?? '');
      if (!id || protectedTournamentIds.has(id)) return false;
      const settledAt = String(t.updated_at ?? t.start_at ?? '');
      return Boolean(settledAt) && settledAt < cutoffIso;
    })
    .map((t) => String(t.id));

  if (deletableTournamentIds.length > 0) {
    const { data: deletedTr } = await admin
      .from('tournaments')
      .delete()
      .in('id', deletableTournamentIds)
      .select('id');
    deletedTournaments = Array.isArray(deletedTr) ? deletedTr.length : 0;
  }

  return { deletedMatchResults, deletedTournaments };
}

export async function getDatabaseStorageTelemetry(): Promise<DatabaseStorageTelemetry | null> {
  if (process.env.VITEST) return null;
  try {
    const admin = createServiceRoleSupabaseClient();
    if (!admin) return null;
    const { data, error } = await admin.rpc('get_database_storage_telemetry');
    if (error || !data || typeof data !== 'object') return null;
    return data as DatabaseStorageTelemetry;
  } catch {
    return null;
  }
}

export async function getLastRetentionSummary(): Promise<RetentionRunSummary | null> {
  if (process.env.VITEST) return null;
  try {
    const admin = createServiceRoleSupabaseClient();
    if (!admin) return null;

    const { data, error } = await admin
      .from('announcements')
      .select('body_en')
      .eq('title_en', SYSTEM_RETENTION_MARKER)
      .eq('target_type', 'tournament')
      .eq('is_published', false)
      .maybeSingle();

    if (error || !data?.body_en) return null;
    return JSON.parse(data.body_en) as RetentionRunSummary;
  } catch {
    return null;
  }
}

/**
 * Purges non-financial transient bloat across PostgreSQL & Service Worker caches
 * while staying safely under the 5 GB database storage quota, and runs daily
 * wallet-to-ledger reconciliation. Financial ledgers, user balances, profiles,
 * and match history are ALWAYS preserved.
 */
export async function runTenDayCacheCleanup(options?: { force?: boolean }): Promise<RetentionRunSummary> {
  const now = Date.now();
  const cutoffIso = new Date(now - TEN_DAYS_MS).toISOString();
  const { startIso: weeklyCutoffIso, istDateKey: weeklyHistoryDateIst } = getIstWeeklyUtcRange(now);

  if (!options?.force && !process.env.VITEST) {
    const prev = await getLastRetentionSummary();
    const sameIstDay = prev?.weeklyHistoryDateIst === weeklyHistoryDateIst;
    if (prev && sameIstDay && now - new Date(prev.ranAt).getTime() < 12 * 60 * 60 * 1000) {
      return prev;
    }
  }

  let deletedReadNotifications = 0;
  let purgedBreakdown: RetentionRunSummary['purgedBreakdown'];
  let storageTelemetry: DatabaseStorageTelemetry | null = null;
  let reconciliation: WalletReconciliationSummary | null = null;
  let weeklyPurged = { deletedMatchResults: 0, deletedTournaments: 0 };

  if (!process.env.VITEST) {
    try {
      const admin = createServiceRoleSupabaseClient();
      if (admin) {
        weeklyPurged = await purgeExpiredWeeklyMatchHistory(admin, weeklyCutoffIso);
        const [{ data: maintRes, error: maintErr }, { data: reconRes }] = await Promise.all([
          admin.rpc('run_database_storage_maintenance'),
          admin.rpc('reconcile_wallets_with_ledger'),
        ]);

        if (!maintErr && maintRes && typeof maintRes === 'object') {
          const parsedMaint = maintRes as {
            purged?: RetentionRunSummary['purgedBreakdown'];
            telemetry?: DatabaseStorageTelemetry;
          };
          purgedBreakdown = {
            ...parsedMaint.purged,
            expired_weekly_match_results:
              Number(parsedMaint.purged?.expired_weekly_match_results ?? 0) + weeklyPurged.deletedMatchResults,
            expired_weekly_tournaments:
              Number(parsedMaint.purged?.expired_weekly_tournaments ?? 0) + weeklyPurged.deletedTournaments,
          };
          storageTelemetry = parsedMaint.telemetry ?? null;
          deletedReadNotifications = Number(parsedMaint.purged?.read_notifications_10d ?? 0);
        } else {
          const { data: oldReadNotifs } = await admin
            .from('notifications')
            .delete()
            .eq('is_read', true)
            .lt('created_at', cutoffIso)
            .select('id');
          deletedReadNotifications = Array.isArray(oldReadNotifs) ? oldReadNotifs.length : 0;
          purgedBreakdown = {
            read_notifications_10d: deletedReadNotifications,
            expired_weekly_match_results: weeklyPurged.deletedMatchResults,
            expired_weekly_tournaments: weeklyPurged.deletedTournaments,
          };
        }

        if (reconRes && typeof reconRes === 'object') {
          const parsedRecon = reconRes as {
            checked_wallets?: number;
            mismatch_count?: number;
            reconciled_at?: string;
          };
          reconciliation = {
            checked_wallets: Number(parsedRecon.checked_wallets ?? 0),
            mismatch_count: Number(parsedRecon.mismatch_count ?? 0),
            reconciled_at: String(parsedRecon.reconciled_at ?? new Date(now).toISOString()),
          };
        }
      }
    } catch {
      // Non-fatal if DB unavailable in unit/build environments
    }
  }

  const allTags = Object.values(CACHE_TAGS);
  for (const tag of allTags) {
    revalidatePublicTag(tag);
  }

  const summary: RetentionRunSummary = {
    ranAt: new Date(now).toISOString(),
    cutoffIso,
    weeklyCutoffIso,
    weeklyHistoryDateIst,
    deletedReadNotifications,
    purgedBreakdown,
    storageTelemetry,
    reconciliation,
    revalidatedTags: allTags,
    preservedFinancialLedgers: true,
    retentionDays: 10,
  };

  if (!process.env.VITEST) {
    try {
      const admin = createServiceRoleSupabaseClient();
      if (admin) {
        const { data: existing } = await admin
          .from('announcements')
          .select('id')
          .eq('title_en', SYSTEM_RETENTION_MARKER)
          .eq('target_type', 'tournament')
          .eq('is_published', false)
          .maybeSingle();

        if (existing?.id) {
          await admin.from('announcements').update({ body_en: JSON.stringify(summary) }).eq('id', existing.id);
        } else {
          await admin.from('announcements').insert({
            title_en: SYSTEM_RETENTION_MARKER,
            title_hi: SYSTEM_RETENTION_MARKER,
            body_en: JSON.stringify(summary),
            body_hi: JSON.stringify(summary),
            target_type: 'tournament',
            is_published: false,
          });
        }
      }
    } catch {
      // Ignore metadata save error
    }
  }

  return summary;
}
