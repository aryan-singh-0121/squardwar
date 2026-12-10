import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';

export const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;
export const TEN_DAYS_SECONDS = 10 * 24 * 60 * 60; // 864000 seconds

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

export interface WalletReconciliationSummary {
  checked_wallets: number;
  mismatch_count: number;
  reconciled_at: string;
}

export interface RetentionRunSummary {
  ranAt: string;
  cutoffIso: string;
  deletedReadNotifications: number;
  purgedBreakdown?: {
    expired_rate_limits?: number;
    expired_login_attempts?: number;
    read_notifications_10d?: number;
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

  if (!options?.force && !process.env.VITEST) {
    const prev = await getLastRetentionSummary();
    if (prev && now - new Date(prev.ranAt).getTime() < 12 * 60 * 60 * 1000) {
      return prev;
    }
  }

  let deletedReadNotifications = 0;
  let purgedBreakdown: RetentionRunSummary['purgedBreakdown'];
  let storageTelemetry: DatabaseStorageTelemetry | null = null;
  let reconciliation: WalletReconciliationSummary | null = null;

  if (!process.env.VITEST) {
    try {
      const admin = createServiceRoleSupabaseClient();
      if (admin) {
        const [{ data: maintRes, error: maintErr }, { data: reconRes }] = await Promise.all([
          admin.rpc('run_database_storage_maintenance'),
          admin.rpc('reconcile_wallets_with_ledger'),
        ]);

        if (!maintErr && maintRes && typeof maintRes === 'object') {
          const parsedMaint = maintRes as {
            purged?: RetentionRunSummary['purgedBreakdown'];
            telemetry?: DatabaseStorageTelemetry;
          };
          purgedBreakdown = parsedMaint.purged;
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
