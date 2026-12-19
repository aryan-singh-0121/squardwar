import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import {
  getAdminRoomSecretsMap,
  upsertMatchRoomCredentials,
  type AdminRoomSecretEntry,
} from '@/features/tournaments/room-secrets';
import type { SupabaseClient } from '@supabase/supabase-js';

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
  isUpdated?: boolean;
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

  const dedupeStamp = Date.now();
  const titleEn = params.isUpdated
    ? `Updated Room ID & Password — ${params.tournamentTitle}`
    : `Room ID & Password Live — ${params.tournamentTitle}`;
  const titleHi = params.isUpdated
    ? `नया रूम ID और पासवर्ड — ${params.tournamentTitle}`
    : `रूम ID और पासवर्ड जारी — ${params.tournamentTitle}`;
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
    tag: `room-${params.matchId}-${dedupeStamp}`,
  });

  return { notifiedCount: userIds.length, userIds };
}

async function ensureTicketForRegistration(params: {
  tournamentId: string;
  userId: string;
  registrationId?: string | null;
  teamId?: string | null;
}): Promise<{ matchId: string | null; ticketCreated: boolean }> {
  const admin = createServiceRoleSupabaseClient();
  if (!admin) return { matchId: null, ticketCreated: false };

  let registrationId = params.registrationId ?? null;
  let teamId = params.teamId ?? null;

  if (!registrationId || !teamId) {
    const { data: regRows } = await admin
      .from('registrations')
      .select('id, team_id, status, teams!inner(captain_id)')
      .eq('tournament_id', params.tournamentId)
      .eq('status', 'approved');

    for (const r of regRows ?? []) {
      const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
      if (tm?.captain_id === params.userId) {
        registrationId = r.id;
        teamId = r.team_id;
        break;
      }
    }
  }

  if (!registrationId || !teamId) {
    return { matchId: null, ticketCreated: false };
  }

  const { data: matchRows } = await admin
    .from('matches')
    .select('id, status')
    .eq('tournament_id', params.tournamentId)
    .in('status', ['scheduled', 'room_released', 'live'])
    .order('match_number', { ascending: true })
    .limit(1);

  const primaryMatchId = matchRows?.[0]?.id ?? null;

  if (primaryMatchId) {
    await admin
      .from('match_teams')
      .upsert(
        { match_id: primaryMatchId, team_id: teamId },
        { onConflict: 'match_id,team_id', ignoreDuplicates: true }
      );
  }

  let ticketQuery = admin
    .from('match_tickets')
    .select('id')
    .eq('registration_id', registrationId)
    .eq('user_id', params.userId);
  if (primaryMatchId) {
    ticketQuery = ticketQuery.eq('match_id', primaryMatchId);
  }
  const { data: existingTicket } = await ticketQuery.limit(1).maybeSingle();
  if (existingTicket) {
    return { matchId: primaryMatchId, ticketCreated: false };
  }

  const randomCode = `TKT-${Math.random().toString(36).slice(2, 6).toUpperCase()}${Date.now().toString(36).slice(-4).toUpperCase()}`;
  const { error: insErr } = await admin.from('match_tickets').insert({
    ticket_code: randomCode,
    tournament_id: params.tournamentId,
    match_id: primaryMatchId,
    team_id: teamId,
    registration_id: registrationId,
    user_id: params.userId,
    status: 'active',
  });

  return { matchId: primaryMatchId, ticketCreated: !insErr };
}

export async function syncRegistrationTicketAndImmediateRoom(params: {
  tournamentId: string;
  userId: string;
  registrationId?: string | null;
  teamId?: string | null;
}): Promise<{
  matchId: string | null;
  roomReleasedImmediately: boolean;
  roomId: string | null;
  roomPassword: string | null;
}> {
  try {
    const admin = createServiceRoleSupabaseClient();
    const ticketRes = await ensureTicketForRegistration(params);
    if (!admin) {
      return { matchId: ticketRes.matchId, roomReleasedImmediately: false, roomId: null, roomPassword: null };
    }

    const [{ data: tr }, { data: matches }] = await Promise.all([
      admin.from('tournaments').select('id, title_en, title_hi, slug, map').eq('id', params.tournamentId).maybeSingle(),
      admin
        .from('matches')
        .select('id, match_number, status, scheduled_at, room_release_at')
        .eq('tournament_id', params.tournamentId)
        .order('match_number', { ascending: true }),
    ]);

    const access = await getPlayerTournamentRoomAccess({
      tournamentId: params.tournamentId,
      userId: params.userId,
      matches: (matches ?? []) as Array<{
        id: string;
        match_number: number;
        status: string;
        scheduled_at: string;
        room_release_at: string;
      }>,
    });

    if (access.roomVisible && access.roomId && access.roomPassword && access.matchId && tr) {
      const startLabel = access.scheduledAt
        ? new Date(access.scheduledAt).toLocaleString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          }) + ' IST'
        : 'Scheduled time';
      const titleEn = `Room ID & Password — ${tr.title_en}`;
      const bodyEn = `Match #${access.matchNumber ?? 1} (${tr.map}) • Room ID: ${access.roomId} • Password: ${access.roomPassword} • Starts: ${startLabel}`;

      await admin.from('notifications').upsert(
        {
          user_id: params.userId,
          type: 'room_released',
          title_en: titleEn,
          title_hi: `रूम ID और पासवर्ड — ${tr.title_hi || tr.title_en}`,
          message_en: bodyEn,
          message_hi: bodyEn,
          reference_id: access.matchId,
          dedupe_key: `room_join_${access.matchId}_${params.userId}_${Date.now()}`,
        },
        { onConflict: 'dedupe_key', ignoreDuplicates: true }
      );

      await sendWebPushToUsers([params.userId], {
        title: titleEn,
        body: `Room ID: ${access.roomId} | Pass: ${access.roomPassword}`,
        url: tr.slug ? `/en/tournaments/${tr.slug}` : '/en/dashboard/tickets',
        tag: `room-join-${access.matchId}`,
      });

      return {
        matchId: access.matchId,
        roomReleasedImmediately: true,
        roomId: access.roomId,
        roomPassword: access.roomPassword,
      };
    }

    return {
      matchId: access.matchId ?? ticketRes.matchId,
      roomReleasedImmediately: false,
      roomId: null,
      roomPassword: null,
    };
  } catch {
    return {
      matchId: null,
      roomReleasedImmediately: false,
      roomId: null,
      roomPassword: null,
    };
  }
}

export async function saveAndPublishMatchRoomCredentials(params: {
  client: SupabaseClient;
  tournament: {
    id: string;
    title_en: string;
    slug?: string | null;
    map: string;
    start_at: string;
    is_team_vs_team?: boolean | null;
  };
  roomId: string;
  roomPassword: string;
  roomReleaseMode?: RoomReleaseMode;
  roomReleaseMinutesBefore?: number;
}): Promise<{
  matchId: string | null;
  roomSaved: boolean;
  releasedNow: boolean;
  notifiedCount: number;
  releaseAtIso: string;
  error: string | null;
}> {
  const cleanRoomId = params.roomId.trim();
  const cleanPassword = params.roomPassword.trim();
  const mode: RoomReleaseMode = params.roomReleaseMode === 'now' ? 'now' : 'before_match';

  const [{ data: existingMatch }, secretsMap] = await Promise.all([
    params.client
      .from('matches')
      .select('id, match_number, status, map, scheduled_at, room_release_at')
      .eq('tournament_id', params.tournament.id)
      .order('match_number', { ascending: true })
      .limit(1)
      .maybeSingle(),
    getAdminRoomSecretsMap(),
  ]);

  const prevSecret = existingMatch ? secretsMap[existingMatch.id] : undefined;
  const credentialsChanged = Boolean(
    !prevSecret || prevSecret.room_id !== cleanRoomId || prevSecret.room_password !== cleanPassword
  );

  const wasAlreadyReleased = Boolean(
    existingMatch &&
      (existingMatch.status === 'room_released' ||
        existingMatch.status === 'live' ||
        (existingMatch.room_release_at && Date.parse(existingMatch.room_release_at) <= Date.now()))
  );

  const plan = computeRoomReleaseIso({
    scheduledAtIso: params.tournament.start_at,
    mode,
    minutesBefore: params.roomReleaseMinutesBefore,
  });

  const hasCreds = Boolean(cleanRoomId && cleanPassword);
  const effectiveImmediate = hasCreds && (plan.isImmediate || (wasAlreadyReleased && credentialsChanged));
  const effectiveReleaseAtIso = effectiveImmediate ? new Date().toISOString() : plan.releaseAtIso;

  const desiredStatus = effectiveImmediate
    ? existingMatch?.status === 'live'
      ? 'live'
      : 'room_released'
    : existingMatch?.status === 'live' ||
        existingMatch?.status === 'completed' ||
        existingMatch?.status === 'cancelled'
      ? existingMatch.status
      : 'scheduled';

  let targetMatchId = existingMatch?.id ?? null;
  let targetMatchNumber = existingMatch?.match_number ?? 1;

  if (!targetMatchId) {
    const { data: insertedMatch } = await params.client
      .from('matches')
      .insert({
        tournament_id: params.tournament.id,
        match_number: 1,
        map: params.tournament.map,
        is_team_vs_team: Boolean(params.tournament.is_team_vs_team),
        scheduled_at: params.tournament.start_at,
        room_release_at: effectiveReleaseAtIso,
        status: desiredStatus,
      })
      .select('id, match_number')
      .maybeSingle();
    targetMatchId = insertedMatch?.id ?? null;
    targetMatchNumber = insertedMatch?.match_number ?? 1;
  } else {
    await params.client
      .from('matches')
      .update({
        scheduled_at: params.tournament.start_at,
        map: params.tournament.map,
        is_team_vs_team: Boolean(params.tournament.is_team_vs_team),
        room_release_at: effectiveReleaseAtIso,
        status: desiredStatus,
      })
      .eq('id', targetMatchId);
  }

  if (!targetMatchId || !hasCreds) {
    return {
      matchId: targetMatchId,
      roomSaved: false,
      releasedNow: false,
      notifiedCount: 0,
      releaseAtIso: effectiveReleaseAtIso,
      error: null,
    };
  }

  const secretRes = await upsertMatchRoomCredentials(params.client, {
    matchId: targetMatchId,
    roomId: cleanRoomId,
    roomPassword: cleanPassword,
    releaseAt: effectiveReleaseAtIso,
  });

  if (secretRes.error) {
    return {
      matchId: targetMatchId,
      roomSaved: false,
      releasedNow: false,
      notifiedCount: 0,
      releaseAtIso: effectiveReleaseAtIso,
      error: secretRes.error,
    };
  }

  let notifiedCount = 0;
  if (effectiveImmediate && (mode === 'now' || credentialsChanged || !wasAlreadyReleased)) {
    const pushed = await notifyJoinedPlayersWithRoomCredentials({
      tournamentId: params.tournament.id,
      matchId: targetMatchId,
      tournamentTitle: params.tournament.title_en,
      tournamentSlug: params.tournament.slug ?? null,
      matchNumber: targetMatchNumber,
      mapName: params.tournament.map,
      scheduledAt: params.tournament.start_at,
      roomId: cleanRoomId,
      roomPassword: cleanPassword,
      mode: 'now',
      isUpdated: Boolean(prevSecret && credentialsChanged),
    });
    notifiedCount = pushed.notifiedCount;
  }

  return {
    matchId: targetMatchId,
    roomSaved: true,
    releasedNow: effectiveImmediate,
    notifiedCount,
    releaseAtIso: effectiveReleaseAtIso,
    error: null,
  };
}

export async function startTournamentEarlyNow(params: {
  client: SupabaseClient;
  tournamentId: string;
  adminId?: string | null;
}): Promise<{
  ok: boolean;
  status: number;
  error?: string;
  tournament?: Record<string, unknown>;
  notifiedCount: number;
}> {
  const { data: tr, error: trErr } = await params.client
    .from('tournaments')
    .select('*')
    .eq('id', params.tournamentId)
    .maybeSingle();

  if (trErr) return { ok: false, status: 400, error: trErr.message, notifiedCount: 0 };
  if (!tr) return { ok: false, status: 404, error: 'Tournament not found', notifiedCount: 0 };

  if (tr.status === 'completed' || tr.status === 'cancelled') {
    return {
      ok: false,
      status: 400,
      error: `Cannot start a ${tr.status} tournament.`,
      notifiedCount: 0,
    };
  }

  const nowIso = new Date().toISOString();
  const { data: updatedTr, error: upErr } = await params.client
    .from('tournaments')
    .update({
      status: 'live',
      start_at: nowIso,
      registration_end: nowIso,
      roster_lock_at: nowIso,
    })
    .eq('id', params.tournamentId)
    .select()
    .single();

  if (upErr || !updatedTr) {
    return { ok: false, status: 400, error: upErr?.message || 'Could not start tournament', notifiedCount: 0 };
  }

  const [{ data: matchRows }, secretsMap] = await Promise.all([
    params.client
      .from('matches')
      .select('id, match_number, map, status')
      .eq('tournament_id', params.tournamentId)
      .in('status', ['scheduled', 'room_released', 'live']),
    getAdminRoomSecretsMap(),
  ]);

  let notifiedCount = 0;
  for (const m of matchRows ?? []) {
    await params.client
      .from('matches')
      .update({
        status: 'live',
        scheduled_at: nowIso,
        room_release_at: nowIso,
      })
      .eq('id', m.id);

    const secret = secretsMap[m.id];
    if (secret?.room_id && secret?.room_password) {
      await upsertMatchRoomCredentials(params.client, {
        matchId: m.id,
        roomId: secret.room_id,
        roomPassword: secret.room_password,
        releaseAt: nowIso,
      });
      const pushRes = await notifyJoinedPlayersWithRoomCredentials({
        tournamentId: params.tournamentId,
        matchId: m.id,
        tournamentTitle: updatedTr.title_en,
        tournamentSlug: updatedTr.slug,
        matchNumber: m.match_number,
        mapName: m.map || updatedTr.map,
        scheduledAt: nowIso,
        roomId: secret.room_id,
        roomPassword: secret.room_password,
        mode: 'now',
      });
      notifiedCount = Math.max(notifiedCount, pushRes.notifiedCount);
    }
  }

  if (params.adminId) {
    await params.client
      .from('admin_activity_logs')
      .insert({
        admin_id: params.adminId,
        action: 'start_tournament_now',
        target_type: 'tournament',
        target_id: params.tournamentId,
        new_data: { start_at: nowIso, status: 'live', notifiedCount },
      })
      .then(() => undefined, () => undefined);
  }

  return { ok: true, status: 200, tournament: updatedTr, notifiedCount };
}

export interface PlayerMatchTicketRow {
  id: string;
  matchId: string | null;
  matchNumber: number | null;
  tournamentTitleEn: string;
  tournamentTitleHi: string;
  tournamentSlug: string | null;
  map: string;
  gameMode: string;
  scheduledAt: string | null;
  roomReleaseAt: string | null;
  roomVisible: boolean;
  roomId: string | null;
  roomPassword: string | null;
  roomConfigured: boolean;
}

export async function getPlayerMatchTicketsWithAccess(userId: string): Promise<PlayerMatchTicketRow[]> {
  const admin = createServiceRoleSupabaseClient();
  if (!admin) return [];

  // Ensure every approved registration owned by this user has an active ticket row synced
  const [{ data: captainTeams }, { data: memberTeams }] = await Promise.all([
    admin.from('teams').select('id').eq('captain_id', userId),
    admin.from('team_members').select('team_id').eq('user_id', userId),
  ]);

  const userTeamIds = Array.from(
    new Set([
      ...(captainTeams ?? []).map((t) => t.id),
      ...(memberTeams ?? []).map((m) => m.team_id),
    ])
  );

  if (userTeamIds.length > 0) {
    const { data: approvedRegs } = await admin
      .from('registrations')
      .select('id, tournament_id, team_id')
      .in('team_id', userTeamIds)
      .eq('status', 'approved');

    for (const reg of approvedRegs ?? []) {
      await ensureTicketForRegistration({
        tournamentId: reg.tournament_id,
        userId,
        registrationId: reg.id,
        teamId: reg.team_id,
      });
    }
  }

  const { data: ticketRows } = await admin
    .from('match_tickets')
    .select(
      'id, status, tournament_id, match_id, tournaments(slug, title_en, title_hi, map, game_mode, status, start_at), matches(id, match_number, map, game_mode, scheduled_at, room_release_at, status)'
    )
    .eq('user_id', userId)
    .neq('status', 'cancelled')
    .order('issued_at', { ascending: false });

  const activeRows = (ticketRows ?? []).filter((r) => {
    const tr = Array.isArray(r.tournaments) ? r.tournaments[0] : r.tournaments;
    const m = Array.isArray(r.matches) ? r.matches[0] : r.matches;
    return (
      tr?.status !== 'completed' &&
      tr?.status !== 'cancelled' &&
      m?.status !== 'completed' &&
      m?.status !== 'cancelled'
    );
  });

  if (activeRows.length === 0) return [];

  const matchIds = Array.from(
    new Set(activeRows.map((r) => r.match_id).filter((id): id is string => Boolean(id)))
  );
  const secretsByMatch = new Map<string, AdminRoomSecretEntry>();

  if (matchIds.length > 0) {
    const { data: secretRows } = await admin
      .schema('internal')
      .from('match_room_secrets')
      .select('match_id, room_id, room_password, release_at, updated_at')
      .in('match_id', matchIds);
    for (const row of secretRows ?? []) {
      secretsByMatch.set(String(row.match_id), row as AdminRoomSecretEntry);
    }

    if (secretsByMatch.size < matchIds.length) {
      const { data: ann } = await admin
        .from('announcements')
        .select('body_en')
        .eq('title_en', '__ARENAX_ADMIN_ROOM_SECRETS_MIRROR__')
        .maybeSingle();
      if (ann?.body_en) {
        try {
          const parsed = JSON.parse(ann.body_en) as Record<string, AdminRoomSecretEntry>;
          for (const mid of matchIds) {
            if (!secretsByMatch.has(mid) && parsed[mid]) {
              secretsByMatch.set(mid, parsed[mid]);
            }
          }
        } catch {
          // ignore malformed mirror
        }
      }
    }
  }

  const nowMs = Date.now();
  return activeRows.map((r) => {
    const tr = Array.isArray(r.tournaments) ? r.tournaments[0] : r.tournaments;
    const m = Array.isArray(r.matches) ? r.matches[0] : r.matches;
    const secret = r.match_id ? secretsByMatch.get(r.match_id) : undefined;
    const releaseAt = secret?.release_at || m?.room_release_at || null;
    const releaseMs = releaseAt ? Date.parse(releaseAt) : Number.POSITIVE_INFINITY;
    const isReleased =
      Boolean(m && (m.status === 'room_released' || m.status === 'live')) ||
      (Number.isFinite(releaseMs) && releaseMs <= nowMs);
    const hasSecret = Boolean(secret?.room_id && secret?.room_password);
    const roomVisible = Boolean(hasSecret && isReleased);

    return {
      id: r.id,
      matchId: r.match_id,
      matchNumber: m?.match_number ?? 1,
      tournamentTitleEn: tr?.title_en ?? 'Joined Match',
      tournamentTitleHi: tr?.title_hi ?? 'Joined Match',
      tournamentSlug: tr?.slug ?? null,
      map: m?.map || tr?.map || 'Bermuda',
      gameMode: m?.game_mode || tr?.game_mode || 'battle_royale',
      scheduledAt: m?.scheduled_at ?? tr?.start_at ?? null,
      roomReleaseAt: releaseAt,
      roomVisible,
      roomId: roomVisible && secret ? secret.room_id : null,
      roomPassword: roomVisible && secret ? secret.room_password : null,
      roomConfigured: hasSecret,
    };
  });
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

  // Fetch tournament registrations, user membership, and room secret in parallel to avoid sequential waterfalls
  const secretQueryPromise =
    activeMatch && !(params.roomSecretsMap && params.roomSecretsMap[activeMatch.id])
      ? admin
          .schema('internal')
          .from('match_room_secrets')
          .select('match_id, room_id, room_password, release_at, updated_at')
          .eq('match_id', activeMatch.id)
          .maybeSingle()
      : Promise.resolve({ data: null });

  const [{ data: memberRegs }, { data: teamMembership }, { data: secretRow }] = await Promise.all([
    admin
      .from('registrations')
      .select('id, seat_number, submitted_ff_ign, submitted_ff_uid, status, team_id, teams!inner(captain_id)')
      .eq('tournament_id', params.tournamentId)
      .in('status', ['approved', 'pending']),
    admin
      .from('team_members')
      .select('team_id')
      .eq('tournament_id', params.tournamentId)
      .eq('user_id', params.userId)
      .maybeSingle(),
    secretQueryPromise,
  ]);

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

  if (!myReg && teamMembership?.team_id) {
    myReg = (memberRegs ?? []).find((r) => r.team_id === teamMembership.team_id) ?? null;
  }

  if (!myReg || myReg.status !== 'approved') {
    return lockedEmpty;
  }

  let secret: AdminRoomSecretEntry | null = null;
  if (activeMatch) {
    if (params.roomSecretsMap && params.roomSecretsMap[activeMatch.id]) {
      secret = params.roomSecretsMap[activeMatch.id];
    } else if (secretRow) {
      secret = secretRow as AdminRoomSecretEntry;
    } else {
      // Fallback mirror check only when internal secret table row is missing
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
