import crypto from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { sendWebPushToUsers } from '@/lib/notifications/push-sender';
import { runTenDayCacheCleanup } from '@/lib/cache/retention';

function safeBearerEquals(authHeader: string | null, expectedSecret: string): boolean {
  if (!authHeader) return false;
  const expected = `Bearer ${expectedSecret}`;
  const hashA = crypto.createHash('sha256').update(authHeader).digest();
  const hashB = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * 1) Automatically marks scheduled matches as `room_released` once within 20 minutes
 *    of scheduled_at (or past room_release_at) when room credentials exist, and
 *    sends deduplicated Room Released notifications + Web Push alerts to joined players.
 * 2) Dispatches 60m / 40m / 20m pre-match reminders to active ticket holders.
 */
async function dispatchMatchReminders(targetUserId?: string) {
  const adminClient = createServiceRoleSupabaseClient();
  const userClient = await createServerSupabaseClient();
  const client = adminClient ?? userClient;

  if (!client) {
    return { configured: false, sent: 0, roomsReleased: 0 };
  }

  // Trigger atomic 20-min automatic room release + notifications in DB if available
  let releasedUsers: string[] = [];
  let roomsReleased = 0;
  try {
    const { data: releaseResult } = await client.rpc('release_due_match_rooms');
    if (releaseResult && typeof releaseResult === 'object') {
      roomsReleased = Number((releaseResult as { released_count?: number }).released_count ?? 0);
      const uList = (releaseResult as { notified_user_ids?: unknown }).notified_user_ids;
      if (Array.isArray(uList)) {
        releasedUsers = uList.filter((u): u is string => typeof u === 'string');
      }
    }
  } catch {
    // RPC may not be applied yet in older DB environments
  }

  if (releasedUsers.length > 0) {
    await sendWebPushToUsers(Array.from(new Set(releasedUsers)), {
      title: 'Room ID & Password Released!',
      body: 'Your match starts within 20 minutes! Open Match Tickets / Matches now to view your Room ID & Password.',
      url: '/en/dashboard/tickets',
      tag: `room-release-${Date.now()}`,
    });
  }

  const now = Date.now();
  const in65Min = new Date(now + 65 * 60_000).toISOString();
  const nowIso = new Date(now).toISOString();

  const { data: upcomingMatches } = await client
    .from('matches')
    .select('id, match_number, map, scheduled_at, tournaments(title_en, title_hi)')
    .in('status', ['scheduled', 'room_released'])
    .gte('scheduled_at', nowIso)
    .lte('scheduled_at', in65Min);

  const eligibleMatches = (upcomingMatches ?? []).filter((m) => {
    const minsLeft = Math.ceil((new Date(m.scheduled_at).getTime() - now) / 60_000);
    return minsLeft > 0 && minsLeft <= 60;
  });

  if (eligibleMatches.length === 0) {
    return { configured: true, sent: 0, roomsReleased };
  }

  // Batch-load active tickets in a single query to avoid N+1 database round-trips
  let ticketQuery = client
    .from('match_tickets')
    .select('match_id, user_id')
    .in(
      'match_id',
      eligibleMatches.map((m) => m.id)
    )
    .eq('status', 'active');

  if (targetUserId) {
    ticketQuery = ticketQuery.eq('user_id', targetUserId);
  }

  const { data: allTickets } = await ticketQuery;
  const ticketsByMatch = new Map<string, Set<string>>();
  for (const row of allTickets ?? []) {
    const set = ticketsByMatch.get(row.match_id) ?? new Set<string>();
    set.add(row.user_id);
    ticketsByMatch.set(row.match_id, set);
  }

  let totalNotified = 0;

  for (const m of eligibleMatches) {
    const minsLeft = Math.ceil((new Date(m.scheduled_at).getTime() - now) / 60_000);
    const milestone = minsLeft > 40 ? '60m' : minsLeft > 20 ? '40m' : '20m';
    const userIds = Array.from(ticketsByMatch.get(m.id) ?? []);
    if (userIds.length === 0) continue;

    const tr = Array.isArray(m.tournaments) ? m.tournaments[0] : m.tournaments;
    const titleEn =
      milestone === '20m'
        ? `Room Released! Match #${m.match_number} Starts in ${minsLeft}m`
        : `Match #${m.match_number} Starts in ~${minsLeft} mins!`;
    const titleHi =
      milestone === '20m'
        ? `रूम जारी! मैच #${m.match_number} ${minsLeft} मिनट में शुरू होगा`
        : `मैच #${m.match_number} लगभग ${minsLeft} मिनट में शुरू होगा!`;
    const msgEn = `Open your Match Ticket / Matches for ${tr?.title_en ?? 'Squad War'} (${m.map}) to view Room ID & Password.`;
    const msgHi = `${tr?.title_hi ?? 'Squad War'} (${m.map}) के रूम आईडी और पासवर्ड के लिए अपना मैच टिकट देखें।`;

    const rows = userIds.map((user_id) => ({
      user_id,
      type: milestone === '20m' ? 'room_released' : 'match_reminder',
      title_en: titleEn,
      title_hi: titleHi,
      message_en: msgEn,
      message_hi: msgHi,
      reference_id: m.id,
      dedupe_key: `match_rem_${m.id}_${milestone}_${user_id}`,
    }));

    const { data: inserted } = await client
      .from('notifications')
      .upsert(rows, { onConflict: 'dedupe_key', ignoreDuplicates: true })
      .select('user_id');

    const newlyNotifiedIds = (inserted ?? []).map((r) => r.user_id);
    if (newlyNotifiedIds.length > 0) {
      await sendWebPushToUsers(newlyNotifiedIds, {
        title: titleEn,
        body: msgEn,
        url: '/en/dashboard/tickets',
        tag: `match-rem-${m.id}-${milestone}`,
      });
      totalNotified += newlyNotifiedIds.length;
    }
  }

  return { configured: true, sent: totalNotified, roomsReleased };
}

export async function POST(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization');

  if (cronSecret && safeBearerEquals(authHeader, cronSecret)) {
    const [res] = await Promise.all([dispatchMatchReminders(), runTenDayCacheCleanup()]);
    return NextResponse.json(res);
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const res = await dispatchMatchReminders(auth.user.id);
  return NextResponse.json(res);
}
