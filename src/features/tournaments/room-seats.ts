import type { RoomSeatEntry } from '@/features/tournaments/service';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';

const SYSTEM_SEAT_ROSTER_TITLE = '__ARENAX_ROOM_SEAT_ROSTER__';

export interface AdminAssignedSeatRecord {
  seat_number: number;
  team_side: 'ally' | 'enemy' | 'auto';
  player_ign: string;
  player_uid: string;
  team_name: string;
  match_id?: string | null;
  user_id?: string | null;
  updated_at?: string;
}

export function resolveEffectiveSeatSide(
  seatNumber: number | null | undefined,
  explicitSide?: 'ally' | 'enemy' | 'auto' | null
): 'ally' | 'enemy' {
  if (explicitSide === 'ally' || explicitSide === 'enemy') {
    return explicitSide;
  }
  const num = seatNumber ?? 1;
  return num % 2 === 1 ? 'ally' : 'enemy';
}

function parseSystemRosterJson(raw: string | null | undefined): AdminAssignedSeatRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AdminAssignedSeatRecord =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as AdminAssignedSeatRecord).seat_number === 'number' &&
        typeof (item as AdminAssignedSeatRecord).player_uid === 'string' &&
        typeof (item as AdminAssignedSeatRecord).player_ign === 'string'
    );
  } catch {
    return [];
  }
}

export async function getAdminAssignedRoomSeats(tournamentId: string): Promise<AdminAssignedSeatRecord[]> {
  if (process.env.VITEST) return [];
  const service = createServiceRoleSupabaseClient();
  if (!service) return [];

  try {
    // Prefer dedicated migration 0018 table when pushed
    const { data: tableRows, error: tableErr } = await service
      .from('match_room_seat_overrides')
      .select('seat_number, team_side, player_ign, player_uid, team_name, match_id, user_id, updated_at')
      .eq('tournament_id', tournamentId)
      .order('seat_number', { ascending: true });

    if (!tableErr && Array.isArray(tableRows)) {
      return tableRows.map((row) => ({
        seat_number: Number(row.seat_number),
        team_side: (row.team_side as 'ally' | 'enemy' | 'auto') ?? 'auto',
        player_ign: String(row.player_ign),
        player_uid: String(row.player_uid),
        team_name: String(row.team_name ?? ''),
        match_id: row.match_id ?? null,
        user_id: row.user_id ?? null,
        updated_at: row.updated_at ?? undefined,
      }));
    }

    // Seamless fallback using hidden system record (is_published = false) on existing schema
    const { data: sysRow } = await service
      .from('announcements')
      .select('content_en')
      .eq('tournament_id', tournamentId)
      .eq('target_type', 'tournament')
      .eq('is_published', false)
      .eq('title_en', SYSTEM_SEAT_ROSTER_TITLE)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    return parseSystemRosterJson(sysRow?.content_en);
  } catch {
    return [];
  }
}

export async function upsertAdminAssignedRoomSeat({
  tournamentId,
  matchId,
  seatNumber,
  teamSide,
  playerIgn,
  playerUid,
  teamName,
  userId,
  assignedBy,
}: {
  tournamentId: string;
  matchId?: string | null;
  seatNumber: number;
  teamSide: 'ally' | 'enemy' | 'auto';
  playerIgn: string;
  playerUid: string;
  teamName?: string;
  userId?: string | null;
  assignedBy?: string | null;
}): Promise<{ ok: boolean; error?: string; seats: AdminAssignedSeatRecord[] }> {
  const service = createServiceRoleSupabaseClient();
  if (!service) {
    return { ok: false, error: 'SUPABASE_SERVICE_ROLE_KEY is required for admin seat writes.', seats: [] };
  }

  const record: AdminAssignedSeatRecord = {
    seat_number: seatNumber,
    team_side: teamSide,
    player_ign: playerIgn.trim(),
    player_uid: playerUid.trim(),
    team_name: (teamName ?? '').trim() || `${teamSide === 'enemy' ? 'Enemy Side' : 'Team A'} #${seatNumber}`,
    match_id: matchId ?? null,
    user_id: userId ?? null,
    updated_at: new Date().toISOString(),
  };

  // Try dedicated migration 0018 table first
  const { error: upsertErr } = await service.from('match_room_seat_overrides').upsert(
    {
      tournament_id: tournamentId,
      match_id: record.match_id,
      seat_number: record.seat_number,
      team_side: record.team_side,
      player_ign: record.player_ign,
      player_uid: record.player_uid,
      team_name: record.team_name,
      user_id: record.user_id,
      assigned_by: assignedBy ?? null,
      updated_at: record.updated_at,
    },
    { onConflict: 'tournament_id,seat_number' }
  );

  if (!upsertErr) {
    const seats = await getAdminAssignedRoomSeats(tournamentId);
    return { ok: true, seats };
  }

  // Fallback to hidden system record in announcements (is_published = false)
  const existing = await getAdminAssignedRoomSeats(tournamentId);
  const nextList = [...existing.filter((s) => s.seat_number !== seatNumber), record].sort(
    (a, b) => a.seat_number - b.seat_number
  );

  const { data: sysRow } = await service
    .from('announcements')
    .select('id')
    .eq('tournament_id', tournamentId)
    .eq('target_type', 'tournament')
    .eq('is_published', false)
    .eq('title_en', SYSTEM_SEAT_ROSTER_TITLE)
    .maybeSingle();

  const serialized = JSON.stringify(nextList);
  if (sysRow?.id) {
    const { error: updErr } = await service
      .from('announcements')
      .update({ content_en: serialized, content_hi: serialized })
      .eq('id', sysRow.id);
    if (updErr) return { ok: false, error: updErr.message, seats: existing };
  } else {
    const { error: insErr } = await service.from('announcements').insert({
      tournament_id: tournamentId,
      target_type: 'tournament',
      is_published: false,
      title_en: SYSTEM_SEAT_ROSTER_TITLE,
      title_hi: SYSTEM_SEAT_ROSTER_TITLE,
      content_en: serialized,
      content_hi: serialized,
      created_by: assignedBy ?? null,
    });
    if (insErr) return { ok: false, error: insErr.message, seats: existing };
  }

  return { ok: true, seats: nextList };
}

export async function removeAdminAssignedRoomSeat(
  tournamentId: string,
  seatNumber: number
): Promise<{ ok: boolean; error?: string; seats: AdminAssignedSeatRecord[] }> {
  const service = createServiceRoleSupabaseClient();
  if (!service) {
    return { ok: false, error: 'SUPABASE_SERVICE_ROLE_KEY is required.', seats: [] };
  }

  const { error: delErr } = await service
    .from('match_room_seat_overrides')
    .delete()
    .eq('tournament_id', tournamentId)
    .eq('seat_number', seatNumber);

  if (!delErr) {
    const seats = await getAdminAssignedRoomSeats(tournamentId);
    return { ok: true, seats };
  }

  const existing = await getAdminAssignedRoomSeats(tournamentId);
  const nextList = existing.filter((s) => s.seat_number !== seatNumber);

  const { data: sysRow } = await service
    .from('announcements')
    .select('id')
    .eq('tournament_id', tournamentId)
    .eq('target_type', 'tournament')
    .eq('is_published', false)
    .eq('title_en', SYSTEM_SEAT_ROSTER_TITLE)
    .maybeSingle();

  if (sysRow?.id) {
    const serialized = JSON.stringify(nextList);
    const { error: updErr } = await service
      .from('announcements')
      .update({ content_en: serialized, content_hi: serialized })
      .eq('id', sysRow.id);
    if (updErr) return { ok: false, error: updErr.message, seats: existing };
  }

  return { ok: true, seats: nextList };
}

export function mergeRoomSeats(
  playerSeats: RoomSeatEntry[],
  adminSeats: AdminAssignedSeatRecord[]
): RoomSeatEntry[] {
  const occupiedNumbers = new Set(
    playerSeats.map((s) => s.seat_number).filter((n): n is number => typeof n === 'number' && n >= 1)
  );

  const normalizedPlayers: RoomSeatEntry[] = playerSeats.map((seat) => {
    const override = seat.seat_number
      ? adminSeats.find((a) => a.seat_number === seat.seat_number)
      : undefined;
    return {
      ...seat,
      team_side: resolveEffectiveSeatSide(seat.seat_number, override?.team_side ?? seat.team_side),
      is_admin_assigned: Boolean(seat.is_admin_assigned),
    };
  });

  const adminOnlySeats: RoomSeatEntry[] = adminSeats
    .filter((a) => !occupiedNumbers.has(a.seat_number))
    .map((a) => ({
      seat_number: a.seat_number,
      registration_id: `admin-seat-${a.seat_number}`,
      team_name: a.team_name || `Slot #${a.seat_number}`,
      team_tag: a.team_side === 'enemy' ? 'ENEMY' : 'ALLY',
      player_ign: a.player_ign,
      player_uid: a.player_uid,
      roster_players: [],
      status: 'approved',
      captain_id: a.user_id ?? '',
      team_side: resolveEffectiveSeatSide(a.seat_number, a.team_side),
      is_admin_assigned: true,
    }));

  return [...normalizedPlayers, ...adminOnlySeats].sort(
    (a, b) => (a.seat_number ?? 9999) - (b.seat_number ?? 9999)
  );
}
