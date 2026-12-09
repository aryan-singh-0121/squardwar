import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';

export const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;
export const TEN_DAYS_SECONDS = 10 * 24 * 60 * 60; // 864000 seconds

const SYSTEM_RETENTION_MARKER = '__ARENAX_CACHE_RETENTION_META__';

export interface RetentionRunSummary {
  ranAt: string;
  cutoffIso: string;
  deletedReadNotifications: number;
  revalidatedTags: string[];
  preservedFinancialLedgers: true;
  retentionDays: 10;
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
 * Purges non-financial transient cache/read notification rows older than 10 days
 * and refreshes all public Next.js cache tags so stale cache entries never linger > 10 days.
 * Financial ledgers, user balances, profiles, and match history are ALWAYS preserved.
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

  if (!process.env.VITEST) {
    try {
      const admin = createServiceRoleSupabaseClient();
      if (admin) {
        const { data: oldReadNotifs } = await admin
          .from('notifications')
          .delete()
          .eq('is_read', true)
          .lt('created_at', cutoffIso)
          .select('id');

        deletedReadNotifications = Array.isArray(oldReadNotifs) ? oldReadNotifs.length : 0;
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
          await admin
            .from('announcements')
            .update({ body_en: JSON.stringify(summary) })
            .eq('id', existing.id);
        } else {
          await admin.from('announcements').insert({
            title_en: SYSTEM_RETENTION_MARKER,
            title_hi: SYSTEM_RETENTION_MARKER,
            body_en: JSON.stringify(summary),
            body_hi: '{}',
            target_type: 'tournament',
            is_published: false,
          });
        }
      }
    } catch {
      // Ignore metadata persistence failures
    }
  }

  return summary;
}
