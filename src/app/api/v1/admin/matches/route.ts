/**
 * File: src/app/api/v1/admin/matches/route.ts
 * Kya Kam Hai (Job): Backend API route (POST/PUT/PATCH) handling /api/v1/admin/matches requests.
 * Controls Features: Encrypted Custom Room ID & Password reveal, Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST, PUT, PATCH.
 * Tables: match_teams, matches | RPCs: admin_cancel_match.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { adminCancelMatchSchema, matchUpsertSchema, roomCredentialsSchema } from '@/lib/validation/schemas';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { CACHE_TAGS, revalidateAndPurgeTournaments, revalidatePublicTag } from '@/lib/cache/tags';
import { getAdminRoomSecretsMap, upsertMatchRoomCredentials } from '@/features/tournaments/room-secrets';
import {
  computeRoomReleaseIso,
  notifyJoinedPlayersWithRoomCredentials,
} from '@/features/tournaments/room-access';

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_matches');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);

  if (body?.action === 'assign_teams') {
    const matchId = body.matchId as string;
    const teamIds = (body.teamIds as string[]) ?? [];
    if (!matchId) return NextResponse.json({ error: 'matchId required' }, { status: 400 });

    await ctx.client.from('match_teams').delete().eq('match_id', matchId);
    if (teamIds.length > 0) {
      const { error } = await ctx.client
        .from('match_teams')
        .insert(teamIds.map((team_id) => ({ match_id: matchId, team_id })));
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ assigned: teamIds.length });
  }

  const roomIdInput = typeof body?.room_id === 'string' ? body.room_id.trim() : '';
  const roomPassInput = typeof body?.room_password === 'string' ? body.room_password.trim() : '';

  const parsed = matchUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid match' }, { status: 400 });
  }

  if (parsed.data.id) {
    const { data, error } = await ctx.client
      .from('matches')
      .update(parsed.data)
      .eq('id', parsed.data.id)
      .select()
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    let roomSaved = false;
    if (roomIdInput && roomPassInput) {
      const secretRes = await upsertMatchRoomCredentials(ctx.client, {
        matchId: data.id,
        roomId: roomIdInput,
        roomPassword: roomPassInput,
        releaseAt: data.room_release_at ?? data.scheduled_at,
      });
      roomSaved = !secretRes.error;
    }

    revalidatePublicTag(CACHE_TAGS.tournaments);
    return NextResponse.json({ match: data, roomSaved });
  }

  const { data, error } = await ctx.client.from('matches').insert(parsed.data).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  let roomSaved = false;
  if (roomIdInput && roomPassInput) {
    const secretRes = await upsertMatchRoomCredentials(ctx.client, {
      matchId: data.id,
      roomId: roomIdInput,
      roomPassword: roomPassInput,
      releaseAt: data.room_release_at ?? data.scheduled_at,
    });
    roomSaved = !secretRes.error;
  }

  revalidatePublicTag(CACHE_TAGS.tournaments);
  return NextResponse.json({ match: data, roomSaved }, { status: 201 });
}

export async function PUT(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_room_credentials');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = roomCredentialsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid credentials' }, { status: 400 });
  }

  const sendNow = body?.sendNow === true || body?.roomReleaseMode === 'now';
  const [{ data: matchRow }, secretsMap] = await Promise.all([
    ctx.client
      .from('matches')
      .select('id, match_number, map, scheduled_at, room_release_at, status, tournament_id, tournaments(title_en, slug)')
      .eq('id', parsed.data.match_id)
      .maybeSingle(),
    getAdminRoomSecretsMap(),
  ]);

  const prevSecret = secretsMap[parsed.data.match_id];
  const credentialsChanged = Boolean(
    !prevSecret ||
      prevSecret.room_id !== parsed.data.room_id.trim() ||
      prevSecret.room_password !== parsed.data.room_password.trim()
  );
  const wasAlreadyReleased = Boolean(
    matchRow &&
      (matchRow.status === 'room_released' ||
        matchRow.status === 'live' ||
        (matchRow.room_release_at && Date.parse(matchRow.room_release_at) <= Date.now()))
  );

  const releasePlan = sendNow
    ? computeRoomReleaseIso({ scheduledAtIso: matchRow?.scheduled_at ?? parsed.data.release_at, mode: 'now' })
    : null;
  const effectiveReleaseAt =
    wasAlreadyReleased && credentialsChanged
      ? new Date().toISOString()
      : (releasePlan?.releaseAtIso ?? parsed.data.release_at);

  const { error } = await upsertMatchRoomCredentials(ctx.client, {
    matchId: parsed.data.match_id,
    roomId: parsed.data.room_id,
    roomPassword: parsed.data.room_password,
    releaseAt: effectiveReleaseAt,
  });

  if (error) return NextResponse.json({ error }, { status: 400 });

  let notifiedCount = 0;
  if ((sendNow || (wasAlreadyReleased && credentialsChanged)) && matchRow) {
    if (matchRow.status !== 'live') {
      await ctx.client
        .from('matches')
        .update({ status: 'room_released', room_release_at: effectiveReleaseAt })
        .eq('id', matchRow.id);
    }

    const tr = Array.isArray(matchRow.tournaments) ? matchRow.tournaments[0] : matchRow.tournaments;
    const pushed = await notifyJoinedPlayersWithRoomCredentials({
      tournamentId: matchRow.tournament_id,
      matchId: matchRow.id,
      tournamentTitle: tr?.title_en ?? 'Tournament Match',
      tournamentSlug: tr?.slug ?? null,
      matchNumber: matchRow.match_number,
      mapName: matchRow.map,
      scheduledAt: matchRow.scheduled_at,
      roomId: parsed.data.room_id,
      roomPassword: parsed.data.room_password,
      mode: 'now',
      isUpdated: Boolean(prevSecret && credentialsChanged),
    });
    notifiedCount = pushed.notifiedCount;
  }

  await revalidateAndPurgeTournaments();
  return NextResponse.json({ saved: true, notifiedCount });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_matches');
  if (!ctx.authorized) {
    return NextResponse.json(
      {
        error: ctx.mfaRequired
          ? 'Google Authenticator (AAL2) verification is required to cancel matches.'
          : 'Forbidden',
        code: ctx.mfaRequired
          ? ctx.enrollRequired
            ? 'ADMIN_MFA_ENROLL_REQUIRED'
            : 'MFA_AAL2_REQUIRED'
          : undefined,
      },
      { status: 403 }
    );
  }
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = adminCancelMatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid match cancellation payload' },
      { status: 400 }
    );
  }

  const { data, error } = await ctx.client.rpc('admin_cancel_match', {
    p_match_id: parsed.data.match_id,
    p_reason: parsed.data.reason,
    p_refund_registrations: parsed.data.refund_registrations,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const notifiedUserIds = Array.isArray((data as { notified_user_ids?: unknown })?.notified_user_ids)
    ? ((data as { notified_user_ids: string[] }).notified_user_ids ?? [])
    : [];

  if (notifiedUserIds.length > 0) {
    await sendWebPushToUsers(notifiedUserIds, {
      title: 'Match Cancelled — Tokens Refunded',
      body: `Reason: ${parsed.data.reason}. Check your Wallet & Match History.`,
      url: '/en/dashboard/history',
      tag: `match-cancel-${parsed.data.match_id}`,
    });
  }

  revalidatePublicTag(CACHE_TAGS.tournaments);
  return NextResponse.json({ cancelled: data });
}
