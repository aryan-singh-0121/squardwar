/**
 * File: src/app/api/v1/admin/announcements/route.ts
 * Purpose: Next.js App Router API handler serving POST requests at /api/v1/admin/announcements.
 * Exports: POST.
 * DB tables: announcements, team_members, profiles, notifications.
 * Security: getAuthorizedAdminContext, safeParse.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/admin/anno...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { announcementSchema } from '@/lib/validation/schemas';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';

export async function POST(request: NextRequest) {
  const ctx = await getAuthorizedAdminContext('manage_announcements');
  if (!ctx.authorized) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (!ctx.client) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const parsed = announcementSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid announcement' }, { status: 400 });
  }

  const nowIso = new Date().toISOString();
  const { data: announcement, error } = await ctx.client
    .from('announcements')
    .insert({
      ...parsed.data,
      publish_at: parsed.data.publish_at || nowIso,
      published_at: parsed.data.is_published ? nowIso : null,
      created_by: ctx.adminId,
    })
    .select()
    .single();

  if (error || !announcement) {
    return NextResponse.json({ error: error?.message ?? 'Failed to publish announcement' }, { status: 400 });
  }

  if (announcement.is_published) {
    let targetUserIds: string[] = [];

    if (announcement.target_type === 'team' && announcement.target_team_id) {
      const { data: members } = await ctx.client
        .from('team_members')
        .select('user_id')
        .eq('team_id', announcement.target_team_id);
      targetUserIds = (members ?? []).map((m) => m.user_id);
    } else if (announcement.target_type === 'tournament' && announcement.tournament_id) {
      const { data: members } = await ctx.client
        .from('team_members')
        .select('user_id')
        .eq('tournament_id', announcement.tournament_id);
      targetUserIds = Array.from(new Set((members ?? []).map((m) => m.user_id)));
    } else {
      const { data: users } = await ctx.client
        .from('profiles')
        .select('id')
        .eq('account_status', 'active')
        .limit(1000);
      targetUserIds = (users ?? []).map((u) => u.id);
    }

    if (targetUserIds.length > 0) {
      const rows = targetUserIds.map((user_id) => ({
        user_id,
        type: 'announcement',
        title_en: announcement.title_en,
        title_hi: announcement.title_hi,
        message_en: announcement.content_en,
        message_hi: announcement.content_hi,
        reference_id: announcement.id,
        dedupe_key: `ann_${announcement.id}_${user_id}`,
      }));

      await ctx.client.from('notifications').upsert(rows, {
        onConflict: 'dedupe_key',
        ignoreDuplicates: true,
      });

      const push = await sendWebPushToUsers(targetUserIds, {
        title: announcement.title_en,
        body: announcement.content_en,
        url: '/en/dashboard/notifications',
        tag: `ann-${announcement.id}`,
      });

      return NextResponse.json({ announcement, push }, { status: 201 });
    }
  }

  return NextResponse.json({ announcement }, { status: 201 });
}
