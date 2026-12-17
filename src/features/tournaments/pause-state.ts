import { unstable_cache } from 'next/cache';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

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

async function readPauseMapUncached(): Promise<{
  recordId: string | null;
  map: Record<string, PauseStateEntry>;
}> {
  if (process.env.VITEST) return { recordId: null, map: {} };
  try {
    const admin = createServiceRoleSupabaseClient();
    if (!admin) return { recordId: null, map: {} };

    const { data, error } = await admin
      .from('announcements')
      .select('id, body_en')
      .eq('title_en', SYSTEM_PAUSE_MARKER)
      .eq('target_type', 'tournament')
      .eq('is_published', false)
      .maybeSingle();

    if (error || !data) return { recordId: null, map: {} };
    const parsed = JSON.parse(data.body_en || '{}') as Record<string, PauseStateEntry>;
    return {
      recordId: data.id,
      map: typeof parsed === 'object' && parsed !== null ? parsed : {},
    };
  } catch {
    return { recordId: null, map: {} };
  }
}

const getCachedPauseMap = unstable_cache(
  async () => {
    const { map } = await readPauseMapUncached();
    return map;
  },
  ['pause-state-map-v1'],
  { revalidate: 30, tags: [CACHE_TAGS.tournaments] }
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
  try {
    const admin = createServiceRoleSupabaseClient();
    if (!admin) return;
    const { recordId, map } = await readPauseMapUncached();
    const key = `${entry.targetType}:${entry.targetId}`;

    if (entry.isPaused) {
      map[key] = entry;
    } else {
      delete map[key];
    }

    const payload = JSON.stringify(map);
    if (recordId) {
      await admin.from('announcements').update({ body_en: payload }).eq('id', recordId);
      revalidatePublicTag(CACHE_TAGS.tournaments);
      return;
    }

    await admin.from('announcements').insert({
      title_en: SYSTEM_PAUSE_MARKER,
      title_hi: SYSTEM_PAUSE_MARKER,
      body_en: payload,
      body_hi: '{}',
      target_type: 'tournament',
      is_published: false,
    });
    revalidatePublicTag(CACHE_TAGS.tournaments);
  } catch {
    // Non-fatal fallback
  }
}
