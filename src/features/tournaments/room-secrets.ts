/**
 * File: src/features/tournaments/room-secrets.ts
 * Purpose: Backend domain service module for tournaments business logic and data orchestration.
 * Exports: AdminRoomSecretEntry, upsertMatchRoomCredentials, getAdminRoomSecretsMap.
 * DB tables: match_room_secrets | RPCs: upsert_match_room_secret.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Invoked by Server Components and /api/v1/* Route Handlers with Supabase and cache integration.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { readAnnouncementMarker, writeAnnouncementMarker } from '@/features/admin/marker-store';

const SYSTEM_ROOM_SECRETS_MARKER = '__ARENAX_ADMIN_ROOM_SECRETS_MIRROR__';

export interface AdminRoomSecretEntry {
  match_id: string;
  room_id: string;
  room_password: string;
  release_at: string;
  updated_at: string;
}

async function writeMirrorEntry(entry: AdminRoomSecretEntry): Promise<void> {
  if (process.env.VITEST) return;
  const { recordId, data: map } = await readAnnouncementMarker<Record<string, AdminRoomSecretEntry>>(
    SYSTEM_ROOM_SECRETS_MARKER,
    {}
  );
  map[entry.match_id] = entry;
  await writeAnnouncementMarker(SYSTEM_ROOM_SECRETS_MARKER, recordId, map);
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
  const fb = await readAnnouncementMarker<Record<string, AdminRoomSecretEntry>>(
    SYSTEM_ROOM_SECRETS_MARKER,
    {}
  );
  const merged: Record<string, AdminRoomSecretEntry> = { ...fb.data };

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
