/**
 * File: src/app/api/v1/admin/matches/pause/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/admin/matches/pause.
 * Exports: POST.
 * DB tables: tournaments, matches, match_tickets, notifications, admin_activity_logs.
 * Security: getAuthorizedAdminContext | Caching: revalidatePublicTag | Hooks: useState.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/admin/matc...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { isTournamentPostStartLocked } from '@/lib/utilities/cn';
import { isUuid } from '@/lib/utilities/upload-security';
import { CACHE_TAGS, revalidatePublicTag } from '@/lib/cache/tags';
import { getPauseState, setPauseState } from '@/features/tournaments/pause-state';

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_matches');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const db = createServiceRoleSupabaseClient() ?? ctx.client;
  if (!db) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = (await request.json().catch(() => null)) as {
    targetType?: 'tournament' | 'match';
    targetId?: string;
    isPaused?: boolean;
    reason?: string;
    notifyPlayers?: boolean;
  } | null;

  if (
    !body?.targetId ||
    !isUuid(body.targetId) ||
    !body?.targetType ||
    !['tournament', 'match'].includes(body.targetType)
  ) {
    return NextResponse.json({ error: 'Valid targetType and targetId UUID required' }, { status: 400 });
  }

  const shouldPause = Boolean(body.isPaused);
  const reason = (body.reason ?? '').trim();
  if (shouldPause && reason.length < 3) {
    return NextResponse.json({ error: 'Pause reason (min 3 chars) is required.' }, { status: 400 });
  }

  const existing = await getPauseState(body.targetType, body.targetId);
  let previousStatus: string | undefined = existing?.previousStatus;

  if (body.targetType === 'tournament') {
    const { data: tr } = await db
      .from('tournaments')
      .select('id, status, title_en, start_at')
      .eq('id', body.targetId)
      .maybeSingle();
    if (!tr) return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
    if (isTournamentPostStartLocked(tr)) {
      return NextResponse.json(
        {
          error:
            'Match started 8+ minutes ago — Tournament Pause is locked. Manage individual player holds inside Match Console.',
        },
        { status: 400 }
      );
    }

    if (shouldPause) {
      previousStatus = tr.status;
      if (tr.status === 'registration_open' || tr.status === 'live') {
        await db.from('tournaments').update({ status: 'registration_closed' }).eq('id', body.targetId);
      }
    } else if (previousStatus && ['published', 'registration_open', 'registration_closed', 'live'].includes(previousStatus)) {
      await db.from('tournaments').update({ status: previousStatus }).eq('id', body.targetId);
    }

    await setPauseState({
      targetType: 'tournament',
      targetId: body.targetId,
      isPaused: shouldPause,
      reason: shouldPause ? reason : '',
      previousStatus,
      pausedAt: new Date().toISOString(),
      pausedBy: ctx.ffadminUsername ?? ctx.adminId ?? 'admin',
    });
  } else {
    const { data: matchRow } = await db
      .from('matches')
      .select('id, status, tournament_id, match_number')
      .eq('id', body.targetId)
      .maybeSingle();
    if (!matchRow) return NextResponse.json({ error: 'Match not found' }, { status: 404 });

    if (shouldPause) {
      previousStatus = matchRow.status;
    }

    await setPauseState({
      targetType: 'match',
      targetId: body.targetId,
      isPaused: shouldPause,
      reason: shouldPause ? reason : '',
      previousStatus,
      pausedAt: new Date().toISOString(),
      pausedBy: ctx.ffadminUsername ?? ctx.adminId ?? 'admin',
    });

    if (body.notifyPlayers && shouldPause) {
      const { data: tickets } = await db
        .from('match_tickets')
        .select('user_id')
        .eq('tournament_id', matchRow.tournament_id)
        .limit(200);
      const userIds = Array.from(new Set((tickets ?? []).map((t) => String(t.user_id))));
      if (userIds.length > 0) {
        const tag = `match_pause_${body.targetId}_${Date.now()}`;
        await db.from('notifications').insert(
          userIds.map((uid) => ({
            user_id: uid,
            type: 'announcement',
            title_en: `Match #${matchRow.match_number} Paused by Admin`,
            title_hi: `मैच #${matchRow.match_number} एडमिन द्वारा रोका गया`,
            message_en: `Reason: ${reason}. Stay tuned for resume alert.`,
            message_hi: `कारण: ${reason}। कृपया अगले अपडेट की प्रतीक्षा करें।`,
            dedupe_key: `${tag}_${uid}`,
          }))
        );
        await sendWebPushToUsers(userIds, {
          title: `Match #${matchRow.match_number} Paused`,
          body: `Reason: ${reason}`,
          url: '/en/dashboard/tickets',
          tag,
        });
      }
    }
  }

  await db.from('admin_activity_logs').insert({
    admin_id: ctx.adminId,
    action: `${body.targetType}_${shouldPause ? 'paused' : 'resumed'}`,
    target_type: body.targetType,
    target_id: body.targetId,
    reason: shouldPause ? reason : 'Resumed by admin',
  });

  revalidatePublicTag(CACHE_TAGS.tournaments);
  return NextResponse.json({
    ok: true,
    isPaused: shouldPause,
    reason: shouldPause ? reason : null,
  });
}
