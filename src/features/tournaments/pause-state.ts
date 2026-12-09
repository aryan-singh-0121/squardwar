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

async function readPauseMap(): Promise<{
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

export async function getAllPauseStates(): Promise<Record<string, PauseStateEntry>> {
  const { map } = await readPauseMap();
  return map;
}

export async function getPauseState(
  targetType: 'tournament' | 'match',
  targetId: string
): Promise<PauseStateEntry | null> {
  const { map } = await readPauseMap();
  return map[`${targetType}:${targetId}`] ?? null;
}

export async function setPauseState(entry: PauseStateEntry): Promise<void> {
  if (process.env.VITEST) return;
  try {
    const admin = createServiceRoleSupabaseClient();
    if (!admin) return;
    const { recordId, map } = await readPauseMap();
    const key = `${entry.targetType}:${entry.targetId}`;

    if (entry.isPaused) {
      map[key] = entry;
    } else {
      delete map[key];
    }

    const payload = JSON.stringify(map);
    if (recordId) {
      await admin.from('announcements').update({ body_en: payload }).eq('id', recordId);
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
  } catch {
    // Non-fatal fallback
  }
}
