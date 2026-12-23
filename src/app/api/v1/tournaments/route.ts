/**
 * File: src/app/api/v1/tournaments/route.ts
 * Kya Kam Hai (Job): Backend API route (GET/POST/PATCH/DELETE) handling /api/v1/tournaments requests.
 * Controls Features: Encrypted Custom Room ID & Password reveal, Automated match reminders & Web Push delivery, L1 + Cloudflare D1 + Next.js ISR caching.
 * Additional Controls: Super-Admin & Staff-Admin RBAC access control, SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Exports: GET, POST, PATCH, DELETE.
 * Tables: tournaments, matches, scoring_rules, admin_activity_logs | RPCs: admin_delete_tournament_safe.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { listPublicTournaments } from '@/features/tournaments/service';
import { tournamentUpsertSchema } from '@/lib/validation/schemas';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { revalidateAndPurgeTournaments } from '@/lib/cache/tags';
import { sanitizeMatchSlotCount } from '@/lib/tournaments/prize-calculator';
import { isTournamentPostStartLocked } from '@/lib/utilities/cn';
import { isUuid } from '@/lib/utilities/upload-security';
import { upsertMatchRoomCredentials } from '@/features/tournaments/room-secrets';
import {
  computeRoomReleaseIso,
  notifyJoinedPlayersWithRoomCredentials,
  saveAndPublishMatchRoomCredentials,
  startTournamentEarlyNow,
  type RoomReleaseMode,
} from '@/features/tournaments/room-access';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import {
  consumeStaffQuotaUsage,
  validateStaffTournamentBudget,
} from '@/features/admin/staff-quotas';
import {
  readCloudflareEdgeCache,
  writeCloudflareEdgeCache,
} from '@/lib/cloudflare/edge-client';
import { scheduleBackgroundTask } from '@/lib/utilities/after-task';
import type { GameMode, TournamentMode, TournamentStatus } from '@/types/database';

const VALID_STATUSES: TournamentStatus[] = [
  'draft',
  'published',
  'registration_open',
  'registration_closed',
  'live',
  'completed',
  'cancelled',
];

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const search = sp.get('search') ?? undefined;
  const mode = (sp.get('mode') as TournamentMode | 'all') ?? 'all';
  const gameMode = (sp.get('gameMode') as GameMode | 'all') ?? 'all';
  const status = (sp.get('status') as TournamentStatus | 'all') ?? 'all';
  const sort = (sp.get('sort') as 'soonest' | 'newest' | 'slots') ?? 'soonest';
  const page = Number(sp.get('page') ?? '1') || 1;
  const pageSize = Number(sp.get('pageSize') ?? '12') || 12;
  const activeOnly = sp.get('includePast') !== 'true';

  const isDefaultPublicQuery =
    !search &&
    mode === 'all' &&
    gameMode === 'all' &&
    status === 'all' &&
    sort === 'soonest' &&
    page === 1 &&
    (pageSize === 12 || pageSize === 48) &&
    activeOnly;
  const edgeCacheKey =
    pageSize === 48 ? 'public_tournaments_v1_48' : 'public_tournaments_v1';

  if (isDefaultPublicQuery) {
    const cached = await readCloudflareEdgeCache<Awaited<ReturnType<typeof listPublicTournaments>>>(
      edgeCacheKey,
      'tournaments'
    );
    if (cached) {
      return NextResponse.json(cached, {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
          'X-Edge-Cache': 'HIT',
        },
      });
    }
  }

  const data = await listPublicTournaments({
    search,
    mode,
    gameMode,
    status,
    sort,
    page,
    pageSize,
    activeOnly,
  });

  if (isDefaultPublicQuery) {
    scheduleBackgroundTask(() =>
      writeCloudflareEdgeCache(edgeCacheKey, data, 360, 'tournaments')
    );
  }

  return NextResponse.json(data, {
    headers: {
      'Cache-Control': 'public, max-age=15, s-maxage=60, stale-while-revalidate=300',
      'CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      'Vercel-CDN-Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
      'X-Robots-Tag': 'index, follow',
      'X-AI-Crawler-Policy': 'allow',
    },
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_tournaments');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const autoCreateMatch = body?.autoCreateMatch !== false;
  const roomIdInput = typeof body?.room_id === 'string' ? body.room_id.trim() : '';
  const roomPasswordInput = typeof body?.room_password === 'string' ? body.room_password.trim() : '';
  const roomReleaseMode: RoomReleaseMode = body?.roomReleaseMode === 'now' ? 'now' : 'before_match';
  const roomReleaseMinutesBefore = Number.isFinite(Number(body?.roomReleaseMinutesBefore))
    ? Number(body.roomReleaseMinutesBefore)
    : 20;
  const parsed = tournamentUpsertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid payload' }, { status: 400 });
  }

  const payload = {
    ...parsed.data,
    maximum_slots: sanitizeMatchSlotCount({
      mode: parsed.data.mode,
      gameMode: parsed.data.game_mode,
      isTeamVsTeam: Boolean(parsed.data.is_team_vs_team),
      requestedSlots: parsed.data.maximum_slots,
    }),
    payment_qr_url: null,
  };

  if (ctx.ffadminRole === 'staff_admin' && ctx.staffId) {
    const slots = Math.max(1, Number(payload.maximum_slots ?? 1));
    const maxKillLiability = Math.max(0, Number(payload.per_kill_tokens ?? 0)) * Math.max(0, slots - 1);
    const effectivePrizeLiability = Math.max(
      Number(payload.winning_prize_tokens ?? 0),
      maxKillLiability
    );
    const budgetCheck = await validateStaffTournamentBudget({
      staffId: ctx.staffId,
      plannedPrizeTokens: effectivePrizeLiability,
      isNewTournament: !payload.id,
      client: ctx.client,
    });
    if (!budgetCheck.ok) {
      return NextResponse.json(
        { error: budgetCheck.error, code: 'STAFF_QUOTA_EXCEEDED' },
        { status: 403 }
      );
    }
  }

  if (payload.id) {
    const { data: beforeUpdate } = await ctx.client
      .from('tournaments')
      .select('id, status, start_at, entry_fee, mode, game_mode, custom_team_size, maximum_slots')
      .eq('id', payload.id)
      .maybeSingle();

    if (beforeUpdate && isTournamentPostStartLocked(beforeUpdate)) {
      const changedProtectedFields =
        Number(beforeUpdate.entry_fee ?? 0) !== Number(payload.entry_fee ?? 0) ||
        beforeUpdate.mode !== payload.mode ||
        beforeUpdate.game_mode !== payload.game_mode ||
        Number(beforeUpdate.custom_team_size ?? 1) !== Number(payload.custom_team_size ?? 1) ||
        Number(beforeUpdate.maximum_slots ?? 0) !== Number(payload.maximum_slots ?? 0) ||
        Boolean(roomIdInput || roomPasswordInput);

      if (changedProtectedFields) {
        return NextResponse.json(
          {
            error:
              'Match started 8+ minutes ago — Room ID/Password, Entry Fee & room slots are locked. Settle results inside Players & Match Console.',
          },
          { status: 400 }
        );
      }
    }

    const { data, error } = await ctx.client
      .from('tournaments')
      .update({ ...payload })
      .eq('id', payload.id)
      .select()
      .maybeSingle();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    if (!data) {
      return NextResponse.json(
        { error: 'Tournament not found (it may have been deleted). Please refresh.' },
        { status: 404 }
      );
    }

    let roomSaved = false;
    let roomNotifiedCount = 0;

    if (roomIdInput && roomPasswordInput) {
      const roomResult = await saveAndPublishMatchRoomCredentials({
        client: ctx.client,
        tournament: data,
        roomId: roomIdInput,
        roomPassword: roomPasswordInput,
        roomReleaseMode,
        roomReleaseMinutesBefore,
      });
      if (roomResult.error) {
        return NextResponse.json({ error: roomResult.error }, { status: 400 });
      }
      roomSaved = roomResult.roomSaved;
      roomNotifiedCount = roomResult.notifiedCount;
    } else if (beforeUpdate && beforeUpdate.start_at !== data.start_at) {
      const releasePlan = computeRoomReleaseIso({
        scheduledAtIso: data.start_at,
        mode: roomReleaseMode,
        minutesBefore: roomReleaseMinutesBefore,
      });
      await ctx.client
        .from('matches')
        .update({
          scheduled_at: data.start_at,
          room_release_at: releasePlan.releaseAtIso,
        })
        .eq('tournament_id', data.id)
        .eq('status', 'scheduled');
    }

    await revalidateAndPurgeTournaments();
    return NextResponse.json({ tournament: data, roomSaved, roomNotifiedCount });
  }

  const { data, error } = await ctx.client
    .from('tournaments')
    .insert({ ...payload, created_by: ctx.adminId })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (ctx.ffadminRole === 'staff_admin' && ctx.staffId) {
    await consumeStaffQuotaUsage({
      staffId: ctx.staffId,
      matchIncrement: 1,
      client: ctx.client,
    });
  }

  let createdMatchId: string | null = null;
  let roomSaved = false;
  if (autoCreateMatch) {
    const releasePlan = computeRoomReleaseIso({
      scheduledAtIso: data.start_at,
      mode: roomReleaseMode,
      minutesBefore: roomReleaseMinutesBefore,
    });
    const roomReleaseIso = releasePlan.releaseAtIso;
    const matchStatus =
      releasePlan.isImmediate && roomIdInput && roomPasswordInput ? 'room_released' : 'scheduled';
    const { data: matchRow } = await ctx.client
      .from('matches')
      .insert({
        tournament_id: data.id,
        match_number: 1,
        map: data.map,
        is_team_vs_team: Boolean(data.is_team_vs_team),
        scheduled_at: data.start_at,
        room_release_at: roomReleaseIso,
        status: matchStatus,
      })
      .select('id')
      .maybeSingle();
    createdMatchId = matchRow?.id ?? null;

    if (createdMatchId && roomIdInput && roomPasswordInput) {
      const secretRes = await upsertMatchRoomCredentials(ctx.client, {
        matchId: createdMatchId,
        roomId: roomIdInput,
        roomPassword: roomPasswordInput,
        releaseAt: roomReleaseIso,
      });
      roomSaved = !secretRes.error;
    }

    await ctx.client.from('scoring_rules').upsert(
      {
        tournament_id: data.id,
        kill_point_value: 1,
        placement_points: { '1': 12, '2': 9, '3': 8, '4': 7, '5': 6, '6': 5, '7': 4, '8': 3 },
      },
      { onConflict: 'tournament_id' }
    );
  }

  await ctx.client.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: 'create_tournament',
    target_type: 'tournament',
    target_id: data.id,
    new_data: {
      ...data,
      autoCreatedMatchId: createdMatchId,
      roomSaved,
      createdByStaffId: ctx.staffId ?? null,
      createdByStaffUsername: ctx.ffadminUsername ?? null,
    },
  });

  await revalidateAndPurgeTournaments();
  return NextResponse.json(
    { tournament: data, matchCreated: Boolean(createdMatchId), roomSaved },
    { status: 201 }
  );
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_tournaments');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    status?: TournamentStatus;
    action?: string;
  } | null;

  if (body?.action === 'start_now') {
    if (!body.id || !isUuid(body.id)) {
      return NextResponse.json({ error: 'Valid tournament UUID required' }, { status: 400 });
    }
    const started = await startTournamentEarlyNow({
      client: ctx.client,
      tournamentId: body.id,
      adminId: ctx.adminId,
    });
    if (!started.ok) {
      return NextResponse.json({ error: started.error || 'Could not start match' }, { status: started.status });
    }
    await revalidateAndPurgeTournaments();
    return NextResponse.json({
      started: true,
      tournament: started.tournament,
      notifiedCount: started.notifiedCount,
    });
  }

  if (!body?.id || !isUuid(body.id) || !body.status || !VALID_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: 'Valid tournament UUID and status required' }, { status: 400 });
  }

  const { data: existing, error: fetchErr } = await ctx.client
    .from('tournaments')
    .select('id, status, registration_end, start_at')
    .eq('id', body.id)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 400 });
  if (!existing) {
    return NextResponse.json(
      { error: 'Tournament not found or already deleted. Refreshing list.' },
      { status: 404 }
    );
  }

  if (isTournamentPostStartLocked(existing) && body.status === 'registration_open') {
    return NextResponse.json(
      { error: 'Match started 8+ minutes ago — registration cannot be reopened.' },
      { status: 400 }
    );
  }

  const updateFields: Record<string, unknown> = { status: body.status };
  if (body.status === 'registration_open') {
    const nowMs = Date.now();
    const regEndMs = Date.parse(existing.registration_end);
    const startMs = Date.parse(existing.start_at);
    if (!Number.isFinite(regEndMs) || regEndMs <= nowMs) {
      // If reopening registration after its deadline passed, extend registration_end cleanly
      const futureCap = Number.isFinite(startMs) && startMs > nowMs + 10 * 60_000
        ? startMs - 5 * 60_000
        : nowMs + 24 * 3_600_000;
      updateFields.registration_end = new Date(Math.max(nowMs + 15 * 60_000, futureCap)).toISOString();
      if (!Number.isFinite(startMs) || startMs <= nowMs) {
        updateFields.start_at = new Date(nowMs + 25 * 3_600_000).toISOString();
      }
    }
  }

  const { data, error } = await ctx.client
    .from('tournaments')
    .update(updateFields)
    .eq('id', body.id)
    .select()
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data) {
    return NextResponse.json(
      { error: 'Could not update tournament status (permission or missing record).' },
      { status: 404 }
    );
  }

  await ctx.client
    .from('admin_activity_logs')
    .insert({
      admin_id: ctx.adminId,
      action: 'update_tournament_status',
      target_type: 'tournament',
      target_id: data.id,
      new_data: updateFields,
    })
    .then(() => undefined, () => undefined);

  await revalidateAndPurgeTournaments();
  return NextResponse.json({ tournament: data });
}

export async function DELETE(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_tournaments');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const id = request.nextUrl.searchParams.get('id');
  if (!id || !isUuid(id)) {
    return NextResponse.json({ error: 'Valid tournament UUID required' }, { status: 400 });
  }

  const reason = request.nextUrl.searchParams.get('reason')?.trim() || 'Deleted by administrator';

  const { data, error } = await ctx.client.rpc('admin_delete_tournament_safe', {
    p_tournament_id: id,
    p_reason: reason,
  });

  if (error) {
    const status = error.message.includes('TOURNAMENT_NOT_FOUND') ? 404 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  const summary = (data ?? {}) as {
    was_completed?: boolean;
    has_started?: boolean;
    has_rewards?: boolean;
    refund_applied?: boolean;
    refunded_count?: number;
    refunded_a_tokens?: number;
    refunded_ar_tokens?: number;
    refunded_user_ids?: string[];
    title_en?: string;
  };

  if (Array.isArray(summary.refunded_user_ids) && summary.refunded_user_ids.length > 0) {
    await sendWebPushToUsers(summary.refunded_user_ids, {
      title: 'Tournament Cancelled — Tokens Refunded',
      body: `"${summary.title_en ?? 'Tournament'}" was cancelled before kickoff. Entry tokens refunded to your Wallet.`,
      url: '/en/dashboard/wallet?tab=history',
      tag: `refund-tour-${id}`,
    });
  }

  await ctx.client
    .from('admin_activity_logs')
    .insert({
      admin_id: ctx.adminId,
      action: 'delete_tournament',
      target_type: 'tournament',
      target_id: id,
      reason,
      new_data: summary,
    })
    .then(() => undefined, () => undefined);

  await revalidateAndPurgeTournaments();
  return NextResponse.json({
    deleted: true,
    id,
    wasCompleted: Boolean(summary.was_completed),
    hasStarted: Boolean(summary.has_started),
    hasRewards: Boolean(summary.has_rewards),
    refundApplied: Boolean(summary.refund_applied),
    refundedCount: Number(summary.refunded_count ?? 0),
    refundedATokens: Number(summary.refunded_a_tokens ?? 0),
    refundedARTokens: Number(summary.refunded_ar_tokens ?? 0),
  });
}
