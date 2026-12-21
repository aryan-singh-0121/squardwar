/**
 * File: src/app/api/v1/teams/route.ts
 * Purpose: Next.js App Router API handler serving GET/POST requests at /api/v1/teams.
 * Exports: GET, POST.
 * DB tables: team_members, teams, profiles.
 * Security: getFastAuthUser, safeParse.
 * Scope: Called by client components, middleware/cron jobs, or external consumers targeting /api/v1/teams.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getFastAuthUser } from '@/lib/supabase/auth-fast';
import { createTeamSchema } from '@/lib/validation/schemas';

export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const user = await getFastAuthUser(supabase);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: memberRows } = await supabase
    .from('team_members')
    .select('team_id')
    .eq('user_id', user.id);

  const teamIds = (memberRows ?? []).map((r) => r.team_id);
  if (teamIds.length === 0) return NextResponse.json({ teams: [] });

  const { data: teams, error } = await supabase
    .from('teams')
    .select('*, tournaments(id, title_en, title_hi, mode, status, roster_lock_at, registration_end), team_members(*, profiles(username, full_name, avatar_url)), registrations(*)')
    .in('id', teamIds)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ teams: teams ?? [] });
}

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const [user, body] = await Promise.all([
    getFastAuthUser(supabase),
    request.json().catch(() => null),
  ]);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const parsed = createTeamSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid team input' }, { status: 400 });
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('freefire_uid, game_nickname, account_status')
    .eq('id', user.id)
    .single();

  if (!profile || profile.account_status !== 'active') {
    return NextResponse.json({ error: 'Your account is restricted.' }, { status: 403 });
  }
  if (!profile.freefire_uid || !profile.game_nickname) {
    return NextResponse.json(
      { error: 'Set your Free Fire UID and in-game nickname in Profile before creating a team.' },
      { status: 400 }
    );
  }

  const { data: team, error: teamError } = await supabase
    .from('teams')
    .insert({
      tournament_id: parsed.data.tournamentId,
      team_name: parsed.data.teamName,
      team_tag: parsed.data.teamTag,
      captain_id: user.id,
      logo_url: parsed.data.logoUrl ?? null,
    })
    .select()
    .single();

  if (teamError || !team) {
    return NextResponse.json({ error: teamError?.message ?? 'Could not create team' }, { status: 400 });
  }

  const { error: memberError } = await supabase.from('team_members').insert({
    tournament_id: parsed.data.tournamentId,
    team_id: team.id,
    user_id: user.id,
    role: 'captain',
    freefire_uid_snapshot: profile.freefire_uid,
    game_nickname_snapshot: profile.game_nickname,
  });

  if (memberError) {
    await supabase.from('teams').delete().eq('id', team.id);
    return NextResponse.json({ error: memberError.message }, { status: 400 });
  }

  return NextResponse.json({ team }, { status: 201 });
}
