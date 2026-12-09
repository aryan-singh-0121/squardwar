import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

const SYSTEM_ROOM_SECRETS_MARKER = '__ARENAX_ADMIN_ROOM_SECRETS_MIRROR__';

export interface AdminRoomSecretEntry {
  match_id: string;
  room_id: string;
  room_password: string;
  release_at: string;
  updated_at: string;
}

async function readMirrorMap(): Promise<{
  recordId: string | null;
  map: Record<string, AdminRoomSecretEntry>;
}> {
  if (process.env.VITEST) return { recordId: null, map: {} };
  try {
    const admin = createServiceRoleSupabaseClient();
    if (!admin) return { recordId: null, map: {} };

    const { data, error } = await admin
      .from('announcements')
      .select('id, body_en')
      .eq('title_en', SYSTEM_ROOM_SECRETS_MARKER)
      .eq('target_type', 'tournament')
      .eq('is_published', false)
      .maybeSingle();

    if (error || !data) return { recordId: null, map: {} };
    const parsed = JSON.parse(data.body_en || '{}') as Record<string, AdminRoomSecretEntry>;
    return {
      recordId: data.id,
      map: typeof parsed === 'object' && parsed !== null ? parsed : {},
    };
  } catch {
    return { recordId: null, map: {} };
  }
}

async function writeMirrorEntry(entry: AdminRoomSecretEntry): Promise<void> {
  if (process.env.VITEST) return;
  try {
    const admin = createServiceRoleSupabaseClient();
    if (!admin) return;
    const { recordId, map } = await readMirrorMap();
    map[entry.match_id] = entry;
    const payload = JSON.stringify(map);

    if (recordId) {
      await admin.from('announcements').update({ body_en: payload }).eq('id', recordId);
      return;
    }

    await admin.from('announcements').insert({
      title_en: SYSTEM_ROOM_SECRETS_MARKER,
      title_hi: SYSTEM_ROOM_SECRETS_MARKER,
      body_en: payload,
      body_hi: '{}',
      target_type: 'tournament',
      is_published: false,
    });
  } catch {
    // Non-fatal mirror error
  }
}

export async function upsertMatchRoomCredentials(
  client: SupabaseClient,
  input: {
    matchId: string;
    roomId: string;
    roomPassword: string;
    releaseAt: string;
  }
): Promise<{ error: string | null }> {
  const cleanRoomId = input.roomId.trim();
  const cleanPassword = input.roomPassword.trim();
  if (!cleanRoomId || !cleanPassword) {
    return { error: 'Both Room ID and Room Password are required.' };
  }

  const { error } = await client.rpc('upsert_match_room_secret', {
    p_match_id: input.matchId,
    p_room_id: cleanRoomId,
    p_room_password: cleanPassword,
    p_release_at: input.releaseAt,
  });

  if (error) {
    return { error: error.message };
  }

  await writeMirrorEntry({
    match_id: input.matchId,
    room_id: cleanRoomId,
    room_password: cleanPassword,
    release_at: input.releaseAt,
    updated_at: new Date().toISOString(),
  });

  return { error: null };
}

/**
 * Only call inside server-authenticated Admin pages/routes.
 * Returns a map of match_id -> stored room_id / room_password for quick Edit prefill.
 */
export async function getAdminRoomSecretsMap(): Promise<Record<string, AdminRoomSecretEntry>> {
  if (process.env.VITEST) return {};
  const fb = await readMirrorMap();
  const merged: Record<string, AdminRoomSecretEntry> = { ...fb.map };

  try {
    const admin = createServiceRoleSupabaseClient();
    if (admin) {
      const { data, error } = await admin
        .schema('internal')
        .from('match_room_secrets')
        .select('match_id, room_id, room_password, release_at, updated_at')
        .limit(300);

      if (!error && Array.isArray(data)) {
        for (const row of data) {
          merged[String(row.match_id)] = {
            match_id: String(row.match_id),
            room_id: String(row.room_id),
            room_password: String(row.room_password),
            release_at: String(row.release_at),
            updated_at: String(row.updated_at ?? new Date().toISOString()),
          };
        }
      }
    }
  } catch {
    // internal schema may not be exposed over PostgREST; mirror fallback covers all saves
  }

  return merged;
}
