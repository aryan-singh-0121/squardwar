/**
 * File: src/app/api/v1/tournaments/report/route.ts
 * Purpose: Next.js App Router API handler serving GET/POST requests at /api/v1/tournaments/report.
 * Exports: GET, POST.
 * DB tables: tournaments, registrations, matches, team_members, profiles (+1 more).
 * Security: getFastAuthUser, checkSharedRateLimit, safeParse.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/tournament...
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { checkSharedRateLimit } from '@/lib/utilities/rate-limit';
import { hashRateLimitKey } from '@/lib/security/cloudflare';
import { resolveClientIp } from '@/lib/utilities/turnstile';
import { stripUnsafeHtml } from '@/lib/utilities/sanitize';
import { isUuid } from '@/lib/utilities/upload-security';
import {
  isReportWindowOpen,
  listReporterTargetsForTournament,
  REPORT_DELAY_AFTER_START_MS,
  submitPlayerReportRecord,
} from '@/features/tournaments/player-reports';

const reportPlayerSchema = z.object({
  tournamentId: z.string().uuid(),
  reportedUserId: z.string().uuid(),
  reportedSeatNumber: z.coerce.number().int().min(1).max(100).nullable().optional(),
  reportedFfUid: z.string().trim().max(32).optional().default(''),
  reportedFfIgn: z.string().trim().max(64).optional().default('').transform(stripUnsafeHtml),
  reasonCategory: z.enum([
    'cheating_hack',
    'teaming_unfair',
    'abusive_behavior',
    'fake_uid_impersonation',
    'no_show_griefing',
    'other',
  ]),
  reasonDetail: z
    .string()
    .trim()
    .min(5, 'Enter at least 5 characters explaining the reason.')
    .max(600, 'Reason must be under 600 characters.')
    .transform(stripUnsafeHtml),
});

export async function GET(request: NextRequest) {
  const tournamentId = request.nextUrl.searchParams.get('tournamentId') ?? '';
  if (!isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Valid tournamentId required' }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const db = createServiceRoleSupabaseClient() ?? supabase;
  if (!supabase || !db) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
  }

  const [user, { data: tournament }] = await Promise.all([
    getFastAuthUser(supabase),
    db.from('tournaments').select('id, start_at').eq('id', tournamentId).maybeSingle(),
  ]);

  if (!tournament) {
    return NextResponse.json({ error: 'Tournament not found' }, { status: 404 });
  }

  const startMs = Date.parse(tournament.start_at);
  const reportWindowOpensAt = Number.isFinite(startMs)
    ? new Date(startMs + REPORT_DELAY_AFTER_START_MS).toISOString()
    : null;
  const windowOpen = isReportWindowOpen(tournament.start_at);
  const reportedUserIds = user
    ? await listReporterTargetsForTournament(tournamentId, user.id)
    : [];

  return NextResponse.json({
    reportedUserIds,
    windowOpen,
    reportWindowOpensAt,
  });
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  const admin = createServiceRoleSupabaseClient();
  if (!supabase || !admin) {
    return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });
  }

  const [user, body] = await Promise.all([
    getFastAuthUser(supabase),
    request.json().catch(() => null),
  ]);
  if (!user) {
    return NextResponse.json({ error: 'Login required to report a player.' }, { status: 401 });
  }

  const ip = resolveClientIp(request.headers);
  const rlKey = await hashRateLimitKey('player_report', `${user.id}:${ip}`);
  const rl = await checkSharedRateLimit(rlKey, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many report requests. Retry in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  const parsed = reportPlayerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid player report data.' },
      { status: 400 }
    );
  }

  if (parsed.data.reportedUserId === user.id) {
    return NextResponse.json({ error: 'You cannot report your own profile.' }, { status: 400 });
  }

  const [{ data: tournament }, { data: regs }, { data: matches }] = await Promise.all([
    admin.from('tournaments').select('id, title_en, start_at').eq('id', parsed.data.tournamentId).maybeSingle(),
    admin
      .from('registrations')
      .select('id, status, team_id, teams!inner(captain_id)')
      .eq('tournament_id', parsed.data.tournamentId)
      .in('status', ['approved', 'pending']),
    admin
      .from('matches')
      .select('id')
      .eq('tournament_id', parsed.data.tournamentId)
      .order('match_number', { ascending: true })
      .limit(1),
  ]);

  if (!tournament) {
    return NextResponse.json({ error: 'Tournament not found.' }, { status: 404 });
  }

  if (!isReportWindowOpen(tournament.start_at)) {
    return NextResponse.json(
      {
        error: 'Reporting opens 10 minutes after the tournament starts.',
        code: 'REPORT_WINDOW_NOT_OPEN',
      },
      { status: 403 }
    );
  }

  const participantCaptainIds = new Set<string>();
  const teamIds: string[] = [];
  for (const r of regs ?? []) {
    if (r.team_id) teamIds.push(r.team_id);
    const tm = Array.isArray(r.teams) ? r.teams[0] : r.teams;
    if (tm?.captain_id) participantCaptainIds.add(String(tm.captain_id));
  }

  if (teamIds.length > 0 && !participantCaptainIds.has(user.id)) {
    const { data: memberMatch } = await admin
      .from('team_members')
      .select('user_id')
      .in('team_id', teamIds)
      .eq('user_id', user.id)
      .maybeSingle();
    if (memberMatch?.user_id) {
      participantCaptainIds.add(String(memberMatch.user_id));
    }
  }

  if (!participantCaptainIds.has(user.id)) {
    return NextResponse.json(
      { error: 'Only joined participants in this tournament can submit player reports.' },
      { status: 403 }
    );
  }

  const [{ data: reporterProf }, { data: reportedProf }] = await Promise.all([
    admin.from('profiles').select('username').eq('id', user.id).maybeSingle(),
    admin.from('profiles').select('username, freefire_uid, game_nickname').eq('id', parsed.data.reportedUserId).maybeSingle(),
  ]);

  const saved = await submitPlayerReportRecord({
    tournamentId: tournament.id,
    tournamentTitle: tournament.title_en,
    matchId: matches?.[0]?.id ?? null,
    reporterUserId: user.id,
    reporterUsername: reporterProf?.username ?? 'player',
    reportedUserId: parsed.data.reportedUserId,
    reportedUsername: reportedProf?.username ?? 'player',
    reportedSeatNumber: parsed.data.reportedSeatNumber ?? null,
    reportedFfUid: parsed.data.reportedFfUid || reportedProf?.freefire_uid || '',
    reportedFfIgn: parsed.data.reportedFfIgn || reportedProf?.game_nickname || '',
    reasonCategory: parsed.data.reasonCategory,
    reasonDetail: parsed.data.reasonDetail,
  });

  if (!saved.ok) {
    return NextResponse.json({ error: saved.error }, { status: saved.duplicate ? 409 : 400 });
  }

  await admin.from('admin_activity_logs').insert({
    admin_id: user.id,
    action: 'player_report_submitted',
    target_type: 'profile',
    target_id: parsed.data.reportedUserId,
    reason: `[${parsed.data.reasonCategory}] ${parsed.data.reasonDetail}`,
    new_data: {
      tournament_id: tournament.id,
      report_id: saved.report.id,
    },
  });

  return NextResponse.json({ reported: true, report: saved.report }, { status: 201 });
}
