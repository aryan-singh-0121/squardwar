/**
 * File: src/lib/cache/tags.ts
 * Purpose: Core library utility (cache) providing security, caching, external API, or validation primitives.
 * Exports: CACHE_TAGS, userSessionTag, userControlsTag, revalidatePublicTag, revalidateAndPurgeTourname...
 * Key internal imports: @/lib/cloudflare/edge-client.
 * Caching: purgeCloudflareEdgeCache, revalidatePublicTag, revalidateTag (+1 more).
 * Scope: Shared infrastructure helper imported across proxy middleware, API handlers, and services.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { revalidatePath, revalidateTag } from 'next/cache';
import { purgeCloudflareEdgeCache } from '@/lib/cloudflare/edge-client';

export const CACHE_TAGS = {
  tournaments: 'public-tournaments',
  leaderboards: 'public-leaderboards',
  siteSettings: 'site-settings',
} as const;

export function userSessionTag(userId: string) {
  return `user-session:${userId}`;
}

export function userControlsTag(userId: string) {
  return `user-controls:${userId}`;
}

export function revalidatePublicTag(tag: string) {
  if (process.env.VITEST) return;
  try {
    revalidateTag(tag, 'default');
  } catch {
    // Ignore when executed outside a Next.js request context
  }

  if (tag === CACHE_TAGS.tournaments) {
    void purgeCloudflareEdgeCache({
      keys: [
        'public_tournaments_v1',
        'public_tournaments_v1_48',
        'public_tournament_snapshot_v1',
        'public_platform_telemetry_v1',
        'daily_leaderboard_v1',
        'global_leaderboards_v1',
      ],
      prefixes: ['tournament_detail_', 'daily_leaderboard_v1_', 'weekly_winners_v1_'],
      categories: ['tournaments', 'leaderboard'],
    });
  } else if (tag === CACHE_TAGS.leaderboards) {
    void purgeCloudflareEdgeCache({
      keys: ['daily_leaderboard_v1', 'global_leaderboards_v1'],
      prefixes: ['daily_leaderboard_v1_', 'weekly_winners_v1_'],
      categories: ['leaderboard'],
    });
  } else if (tag === CACHE_TAGS.siteSettings) {
    void purgeCloudflareEdgeCache({
      keys: ['public_site_settings_v1'],
      categories: ['settings'],
    });
  }
}

export async function revalidateAndPurgeTournaments(): Promise<void> {
  if (process.env.VITEST) return;
  try {
    revalidateTag(CACHE_TAGS.tournaments, 'default');
    revalidateTag(CACHE_TAGS.leaderboards, 'default');
    revalidatePath('/[locale]', 'page');
    revalidatePath('/[locale]/tournaments', 'page');
    revalidatePath('/en');
    revalidatePath('/hi');
    revalidatePath('/en/tournaments');
    revalidatePath('/hi/tournaments');
  } catch {
    // Ignore when executed outside a Next.js request context
  }
  await purgeCloudflareEdgeCache({
    keys: [
      'public_tournaments_v1',
      'public_tournaments_v1_48',
      'public_tournament_snapshot_v1',
      'public_platform_telemetry_v1',
      'daily_leaderboard_v1',
      'global_leaderboards_v1',
    ],
    prefixes: ['tournament_detail_', 'daily_leaderboard_v1_', 'weekly_winners_v1_'],
    categories: ['tournaments', 'leaderboard'],
  });
}
