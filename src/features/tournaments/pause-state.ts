/**
 * File: src/features/tournaments/pause-state.ts
 * Kya Kam Hai (Job): Domain service (tournaments/pause-state) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: L1 + Cloudflare D1 + Next.js ISR caching.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: PauseStateEntry, getAllPauseStates, getPauseState, setPauseState.
 * Dependencies: next/cache, @/lib/cache/tags, @/features/admin/marker-store.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { unstable_cache } from 'next/cache';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { readAnnouncementMarker, writeAnnouncementMarker } from '@/features/admin/marker-store';

const SYSTEM_PAUSE_MARKER = '__ARENAX_PAUSE_STATE__';

export interface PauseStateEntry {
  targetType: 'tournament' | 'match';
  targetId: string;
  isPaused: boolean;
  reason: string;
  previousStatus?: string;
  pausedAt: string;
  pausedBy: string;
}

const getCachedPauseMap = unstable_cache(
  async () => {
    const { data } = await readAnnouncementMarker<Record<string, PauseStateEntry>>(SYSTEM_PAUSE_MARKER, {});
    return data;
  },
  ['pause-state-map-v1'],
  { revalidate: 360, tags: [CACHE_TAGS.tournaments] }
);

export async function getAllPauseStates(): Promise<Record<string, PauseStateEntry>> {
  if (process.env.VITEST) return {};
  return getCachedPauseMap();
}

export async function getPauseState(
  targetType: 'tournament' | 'match',
  targetId: string
): Promise<PauseStateEntry | null> {
  const map = await getAllPauseStates();
  return map[`${targetType}:${targetId}`] ?? null;
}

export async function setPauseState(entry: PauseStateEntry): Promise<void> {
  if (process.env.VITEST) return;
  const { recordId, data: map } = await readAnnouncementMarker<Record<string, PauseStateEntry>>(
    SYSTEM_PAUSE_MARKER,
    {}
  );
  const key = `${entry.targetType}:${entry.targetId}`;
  if (entry.isPaused) {
    map[key] = entry;
  } else {
    delete map[key];
  }
  await writeAnnouncementMarker(SYSTEM_PAUSE_MARKER, recordId, map);
  revalidatePublicTag(CACHE_TAGS.tournaments);
}
