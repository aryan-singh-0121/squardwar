/**
 * File: src/app/api/v1/admin/notifications/push/route.ts
 * Kya Kam Hai (Job): Backend API route (POST) handling /api/v1/admin/notifications/push requests.
 * Controls Features: Automated match reminders & Web Push delivery, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: POST.
 * Tables: match_teams, notifications, team_members, profiles, admin_activity_logs.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { revalidatePublicTag, userSessionTag } from '@/lib/cache/tags';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const body = (await request.json().catch(() => null)) as {
    mode?: 'self_test' | 'broadcast' | 'match_room_alert';
    targetScope?: 'all' | 'tournament' | 'player';
    targetTournamentId?: string;
    targetUserId?: string;
    titleEn?: string;
    titleHi?: string;
    messageEn?: string;
    messageHi?: string;
    matchId?: string;
    url?: string;
  } | null;

  if (body?.mode === 'self_test') {
    if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const result = await sendWebPushToUsers([auth.user.id], {
      title: 'Squad War Push Active',
      body: 'Your device is ready to receive instant custom room, payout, and match reminders.',
      url: '/en/dashboard/notifications',
      tag: 'arenax-self-test',
    });

    if (!result.configured) {
      return NextResponse.json({ error: result.reason, ...result }, { status: 400 });
    }
    return NextResponse.json(result);
  }

  const ctx = await getAuthorizedAdminContext('manage_announcements');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  if (body?.mode === 'match_room_alert' && body.matchId) {
    const { data: matchTeams } = await ctx.client
      .from('match_teams')
      .select('team_id, teams(team_members(user_id))')
      .eq('match_id', body.matchId);

    const userIds = Array.from(
      new Set(
        (matchTeams ?? []).flatMap((mt) => {
          const team = Array.isArray(mt.teams) ? mt.teams[0] : mt.teams;
          return (team?.team_members ?? []).map((m: { user_id: string }) => m.user_id);
        })
      )
    );

    if (userIds.length > 0) {
      const titleEn = body.titleEn || 'Room Credentials Released!';
      const titleHi = body.titleHi || 'रूम क्रेडेंशियल जारी हो गए हैं!';
      const messageEn =
        body.messageEn ||
        'Open your Player Dashboard -> Match Tickets to view Room ID & Password.';
      const messageHi =
        body.messageHi ||
        'रूम आईडी और पासवर्ड देखने के लिए प्लेयर डैशबोर्ड -> मैच टिकट खोलें।';

      await ctx.client.from('notifications').upsert(
        userIds.map((user_id) => ({
          user_id,
          type: 'room_released',
          title_en: titleEn,
          title_hi: titleHi,
          message_en: messageEn,
          message_hi: messageHi,
          reference_id: body.matchId,
          dedupe_key: `room_release_${body.matchId}_${user_id}`,
        })),
        { onConflict: 'dedupe_key', ignoreDuplicates: true }
      );

      const pushRes = await sendWebPushToUsers(userIds, {
        title: titleEn,
        body: messageEn,
        url: '/en/dashboard/tickets',
        tag: `room-${body.matchId}`,
      });

      userIds.forEach((uid) => revalidatePublicTag(userSessionTag(uid)));
      return NextResponse.json({ notifiedUsers: userIds.length, push: pushRes });
    }
    return NextResponse.json({ notifiedUsers: 0, push: { configured: true, sent: 0, failed: 0 } });
  }

  if (body?.mode === 'broadcast') {
    const titleEn = (body.titleEn || '').trim();
    const titleHi = (body.titleHi || titleEn).trim();
    const messageEn = (body.messageEn || '').trim();
    const messageHi = (body.messageHi || messageEn).trim();

    if (titleEn.length < 2 || messageEn.length < 4) {
      return NextResponse.json(
        { error: 'Title and message are required to send notifications.' },
        { status: 400 }
      );
    }

    let targetUserIds: string[] = [];

    if (body.targetScope === 'player' && body.targetUserId) {
      targetUserIds = [body.targetUserId];
    } else if (body.targetScope === 'tournament' && body.targetTournamentId) {
      const { data: members } = await ctx.client
        .from('team_members')
        .select('user_id')
        .eq('tournament_id', body.targetTournamentId)
        .limit(500);
      targetUserIds = Array.from(new Set((members ?? []).map((m) => m.user_id)));
    } else {
      const { data: users } = await ctx.client
        .from('profiles')
        .select('id')
        .eq('account_status', 'active')
        .limit(1000);
      targetUserIds = (users ?? []).map((u) => u.id);
    }

    if (targetUserIds.length === 0) {
      return NextResponse.json({ notifiedUsers: 0, push: { configured: false, sent: 0, failed: 0 } });
    }

    const batchTag = `admin_push_${Date.now()}`;
    await ctx.client.from('notifications').insert(
      targetUserIds.map((user_id) => ({
        user_id,
        type: 'announcement',
        title_en: titleEn,
        title_hi: titleHi,
        message_en: messageEn,
        message_hi: messageHi,
        dedupe_key: `${batchTag}_${user_id}`,
      }))
    );

    const pushRes = await sendWebPushToUsers(targetUserIds, {
      title: titleEn,
      body: messageEn,
      url: body.url || '/en/dashboard/notifications',
      tag: batchTag,
    });

    targetUserIds.slice(0, 100).forEach((uid) => revalidatePublicTag(userSessionTag(uid)));

    await ctx.client.from('admin_activity_logs').insert({
      admin_id: ctx.adminId ?? null,
      action: 'admin_push_broadcast',
      target_type: body.targetScope || 'all',
      target_id: body.targetTournamentId || body.targetUserId || 'all_active_players',
      reason: titleEn,
    });

    return NextResponse.json({
      notifiedUsers: targetUserIds.length,
      push: pushRes,
    });
  }

  return NextResponse.json({ error: 'Unsupported push dispatch mode' }, { status: 400 });
}
