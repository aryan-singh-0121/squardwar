import { revalidateTag } from 'next/cache';
import { invalidateCloudflareEdgeCache } from '@/lib/cloudflare/edge-client';

export const CACHE_TAGS = {
  tournaments: 'public-tournaments',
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
    void invalidateCloudflareEdgeCache('public_tournaments_v1');
    void invalidateCloudflareEdgeCache('public_tournament_snapshot_v1');
    void invalidateCloudflareEdgeCache('public_platform_telemetry_v1');
  } else if (tag === CACHE_TAGS.siteSettings) {
    void invalidateCloudflareEdgeCache('public_site_settings_v1');
  }
}

export async function revalidateAndPurgeTournaments(): Promise<void> {
  if (process.env.VITEST) return;
  try {
    revalidateTag(CACHE_TAGS.tournaments, 'default');
  } catch {
    // Ignore when executed outside a Next.js request context
  }
  await Promise.allSettled([
    invalidateCloudflareEdgeCache('public_tournaments_v1'),
    invalidateCloudflareEdgeCache('public_tournament_snapshot_v1'),
    invalidateCloudflareEdgeCache('public_platform_telemetry_v1'),
  ]);
}
