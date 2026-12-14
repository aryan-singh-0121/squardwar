import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import type { AdminRoomSecretEntry } from '@/features/tournaments/room-secrets';

export type RoomReleaseMode = 'now' | 'before_match';

export interface PlayerRoomAccessView {
  isJoined: boolean;
  joinedSeat: number | null;
  playerIgn: string | null;
  playerUid: string | null;
  matchId: string | null;
  matchNumber: number | null;
  matchStatus: string | null;
  scheduledAt: string | null;
  releaseAt: string | null;
  roomConfigured: boolean;
  roomVisible: boolean;
  roomId: string | null;
  roomPassword: string | null;
}

export function computeRoomReleaseIso(params: {
  scheduledAtIso: string;
  mode?: RoomReleaseMode;
  minutesBefore?: number;
  nowMs?: number;
}): {
  releaseAtIso: string;
  isImmediate: boolean;
  minutesBefore: number;
} {
  const mode: RoomReleaseMode = params.mode === 'now' ? 'now' : 'before_match';
  const nowMs = params.nowMs ?? Date.now();
  const safeMinutes = Math.min(240, Math.max(1, Math.round(Number(params.minutesBefore ?? 20))));

  if (mode === 'now') {
    return {
      releaseAtIso: new Date(nowMs).toISOString(),
      isImmediate: true,
      minutesBefore: 0,
    };
  }

  const startMs = new Date(params.scheduledAtIso).getTime();
  if (Number.isNaN(startMs)) {
    return {
      releaseAtIso: new Date(nowMs + safeMinutes * 60_000).toISOString(),
      isImmediate: false,
      minutesBefore: safeMinutes,
    };
  }

  const targetMs = Math.max(nowMs, startMs - safeMinutes * 60_000);
  return {
    releaseAtIso: new Date(targetMs).toISOString(),
    isImmediate: targetMs <= nowMs,
    minutesBefore: safeMinutes,
  };
}

export async function notifyJoinedPlayersWithRoomCredentials(params: {
  tournamentId: string;
  matchId: string;
  tournamentTitle: string;
  tournamentSlug?: string | null;
  matchNumber?: number;
  mapName?: string | null;
  scheduledAt?: string | null;
  roomId: string;
  roomPassword: string;
  mode: RoomReleaseMode;
}): Promise<{ notifiedCount: number; userIds: string[] }> {
  const admin = createServiceRoleSupabaseClient();
  if (!admin) return { notifiedCount: 0, userIds: [] };

  const userIdsSet = new Set<string>();

  const [{ data: regRows }, { data: ticketRows }] = await Promise.all([
    admin
      .from('registrations')
      .select('id, team_id, status, teams!inner(captain_id)')
      .eq('tournament_id', params.tournamentId)
      .in('status', ['approved', 'pending']),
    admin
      .from('match_tickets')
      .select('user_id')
      .eq('tournament_id', params.tournamentId)
      .in('status', ['active', 'issued']),
  ]);

  const teamIds: string[] = [];
  for (const row of regRows ?? []) {
    if (row.team_id) teamIds.push(row.team_id);
    const tm = Array.isArray(row.teams) ? row.teams[0] : row.teams;
    if (tm?.captain_id) userIdsSet.add(tm.captain_id);
  }

  if (teamIds.length > 0) {
    const { data: memberRows } = await admin
      .from('team_members')
      .select('user_id')
      .in('team_id', teamIds);
    for (const m of memberRows ?? []) {
      if (m.user_id) userIdsSet.add(m.user_id);
    }
  }

  for (const t of ticketRows ?? []) {
    if (t.user_id) userIdsSet.add(t.user_id);
  }

  const userIds = Array.from(userIdsSet);
  if (userIds.length === 0) return { notifiedCount: 0, userIds: [] };

  const matchNum = params.matchNumber ?? 1;
  const mapLabel = params.mapName || 'Bermuda';
  const startLabel = params.scheduledAt
    ? new Date(params.scheduledAt).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }) + ' IST'
    : 'Scheduled time';

  const dedupeStamp = Math.floor(Date.now() / 1000);
  const titleEn = `Room ID & Password Live — ${params.tournamentTitle}`;
  const titleHi = `रूम ID और पासवर्ड जारी — ${params.tournamentTitle}`;
  const bodyEn = `Match #${matchNum} (${mapLabel}) • Starts: ${startLabel} • Room ID: ${params.roomId} • Password: ${params.roomPassword}`;
  const bodyHi = `मैच #${matchNum} (${mapLabel}) • समय: ${startLabel} • रूम ID: ${params.roomId} • पासवर्ड: ${params.roomPassword}`;

  const notificationRows = userIds.map((uid) => ({
    user_id: uid,
    type: 'room_released',
    title_en: titleEn,
    title_hi: titleHi,
    message_en: bodyEn,
    message_hi: bodyHi,
    reference_id: params.matchId,
    dedupe_key: `room_live_${params.matchId}_${uid}_${dedupeStamp}`,
  }));

  await admin.from('notifications').upsert(notificationRows, { onConflict: 'dedupe_key', ignoreDuplicates: true });

  const targetUrl = params.tournamentSlug ? `/en/tournaments/${params.tournamentSlug}` : '/en/dashboard/tickets';
  await sendWebPushToUsers(userIds, {
    title: titleEn,
    body: `Room ID: ${params.roomId} | Pass: ${params.roomPassword} (${startLabel})`,
    url: targetUrl,
    tag: `room-${params.matchId}`,
  });

  return { notifiedCount: userIds.length, userIds };
}

export async function getPlayerTournamentRoomAccess(params: {
  tournamentId: string;
  userId?: string | null;
  matches: Array<{
    id: string;
    match_number: number;
    status: string;
    scheduled_at: string;
    room_release_at: string;
  }>;
  roomSecretsMap?: Record<string, AdminRoomSecretEntry>;
}): Promise<PlayerRoomAccessView> {
  const activeMatch =
    params.matches.find((m) => m.status === 'live') ??
    params.matches.find((m) => m.status === 'room_released') ??
    params.matches.find((m) => m.status === 'scheduled') ??
    params.matches[0] ??
    null;

  const baseReleaseAt = activeMatch?.room_release_at ?? null;
  const baseScheduledAt = activeMatch?.scheduled_at ?? null;

  const lockedEmpty: PlayerRoomAccessView = {
    isJoined: false,
    joinedSeat: null,
    playerIgn: null,
    playerUid: null,
    matchId: activeMatch?.id ?? null,
    matchNumber: activeMatch?.match_number ?? null,
    matchStatus: activeMatch?.status ?? null,
    scheduledAt: baseScheduledAt,
    releaseAt: baseReleaseAt,
    roomConfigured: false,
    roomVisible: false,
    roomId: null,
    roomPassword: null,
  };

  if (!params.userId) return lockedEmpty;

  const admin = createServiceRoleSupabaseClient();
  if (!admin) return lockedEmpty;

  const { data: memberRegs } = await admin
    .from('registrations')
    .select('id, seat_number, submitted_ff_ign, submitted_ff_uid, status, team_id, teams!inner(captain_id)')
    .eq('tournament_id', params.tournamentId)
    .in('status', ['approved', 'pending']);

  let myReg:
    | {
        id: string;
        seat_number: number | null;
        submitted_ff_ign: string | null;
        submitted_ff_uid: string | null;
        status: string;
      }
    | null = null;

  for (const reg of memberRegs ?? []) {
    const tm = Array.isArray(reg.teams) ? reg.teams[0] : reg.teams;
    if (tm?.captain_id === params.userId) {
      myReg = reg;
      break;
    }
  }

  if (!myReg) {
    const { data: teamMembership } = await admin
      .from('team_members')
      .select('team_id')
      .eq('tournament_id', params.tournamentId)
      .eq('user_id', params.userId)
      .maybeSingle();

    if (teamMembership?.team_id) {
      myReg = (memberRegs ?? []).find((r) => r.team_id === teamMembership.team_id) ?? null;
    }
  }

  if (!myReg || myReg.status !== 'approved') {
    return lockedEmpty;
  }

  let secret: AdminRoomSecretEntry | null = null;
  if (activeMatch) {
    if (params.roomSecretsMap && params.roomSecretsMap[activeMatch.id]) {
      secret = params.roomSecretsMap[activeMatch.id];
    } else {
      const { data: secretRow } = await admin
        .schema('internal')
        .from('match_room_secrets')
        .select('match_id, room_id, room_password, release_at, updated_at')
        .eq('match_id', activeMatch.id)
        .maybeSingle();
      if (secretRow) {
        secret = secretRow as AdminRoomSecretEntry;
      } else {
        // Fallback mirror check
        const { data: ann } = await admin
          .from('announcements')
          .select('body_en')
          .eq('title_en', '__ARENAX_ADMIN_ROOM_SECRETS_MIRROR__')
          .maybeSingle();
        if (ann?.body_en) {
          try {
            const parsed = JSON.parse(ann.body_en) as Record<string, AdminRoomSecretEntry>;
            secret = parsed?.[activeMatch.id] ?? null;
          } catch {
            // ignore
          }
        }
      }
    }
  }

  const effectiveReleaseAt = secret?.release_at || activeMatch?.room_release_at || null;
  const releaseMs = effectiveReleaseAt ? new Date(effectiveReleaseAt).getTime() : Number.POSITIVE_INFINITY;
  const matchClosed = activeMatch?.status === 'cancelled' || activeMatch?.status === 'completed';
  const matchReleased =
    !matchClosed &&
    Boolean(activeMatch) &&
    (activeMatch?.status === 'room_released' || activeMatch?.status === 'live' || releaseMs <= Date.now());

  const hasSecret = Boolean(secret?.room_id && secret?.room_password);
  const canViewCredentials = Boolean(hasSecret && matchReleased);

  return {
    isJoined: true,
    joinedSeat: myReg.seat_number ?? 1,
    playerIgn: myReg.submitted_ff_ign ?? null,
    playerUid: myReg.submitted_ff_uid ?? null,
    matchId: activeMatch?.id ?? null,
    matchNumber: activeMatch?.match_number ?? null,
    matchStatus: activeMatch?.status ?? null,
    scheduledAt: baseScheduledAt,
    releaseAt: effectiveReleaseAt,
    roomConfigured: hasSecret,
    roomVisible: canViewCredentials,
    roomId: canViewCredentials && secret ? secret.room_id : null,
    roomPassword: canViewCredentials && secret ? secret.room_password : null,
  };
}
