/**
 * File: src/features/tournaments/pause-state.ts
 * Purpose: Backend domain service module for tournaments business logic and data orchestration.
 * Exports: PauseStateEntry, getAllPauseStates, getPauseState, setPauseState.
 * Key internal imports: @/lib/cache/tags, @/features/admin/marker-store.
 * Caching: unstable_cache, revalidatePublicTag | Hooks: useState.
 * Scope: Invoked by Server Components and /api/v1/* Route Handlers with Supabase and cache integration.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
