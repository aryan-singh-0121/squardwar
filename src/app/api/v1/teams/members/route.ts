/**
 * File: src/app/api/v1/teams/members/route.ts
 * Kya Kam Hai (Job): Backend API route (POST/DELETE) handling /api/v1/teams/members requests.
 * Controls Features: @/lib/supabase/server, @/lib/validation/schemas, @/lib/utilities/cn.
 * Additional Controls: @/lib/utilities/upload-security.
 * Exports: POST, DELETE.
 * Tables: teams, tournaments, team_members, profiles.
 * Runtime Scope: Server/Edge Runtime with Zod/auth guards | Squad War Platform.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { addTeamMemberSchema } from '@/lib/validation/schemas';
import { teamSizeForMode } from '@/lib/utilities/cn';
import { isUuid, sanitizePostgrestFilterTerm } from '@/lib/utilities/upload-security';

export async function POST(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = addTeamMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid member data' }, { status: 400 });
  }

  const { teamId, tournamentId, memberUsernameOrUid } = parsed.data;

  const [{ data: team }, { data: tournament }, { count: currentCount }] = await Promise.all([
    supabase.from('teams').select('*').eq('id', teamId).single(),
    supabase.from('tournaments').select('mode, custom_team_size').eq('id', tournamentId).single(),
    supabase.from('team_members').select('id', { count: 'exact', head: true }).eq('team_id', teamId),
  ]);

  if (!team || !tournament) {
    return NextResponse.json({ error: 'Team or tournament not found' }, { status: 404 });
  }
  if (team.captain_id !== auth.user.id) {
    return NextResponse.json({ error: 'Only the team captain can add members' }, { status: 403 });
  }

  const maxPlayers = teamSizeForMode(
    tournament.mode as 'solo' | 'duo' | 'squad' | 'custom',
    tournament.custom_team_size ?? 4
  );
  if ((currentCount ?? 0) >= maxPlayers) {
    return NextResponse.json(
      { error: `Team is already full for ${tournament.mode} format (${maxPlayers} players max).` },
      { status: 400 }
    );
  }

  const rawTerm = memberUsernameOrUid.replace(/^@/, '').trim();
  const queryTerm = sanitizePostgrestFilterTerm(rawTerm, 40).replace(/[^a-zA-Z0-9_.-]/g, '');
  if (!queryTerm) {
    return NextResponse.json({ error: 'Invalid player username or Free Fire UID' }, { status: 400 });
  }
  const { data: candidate } = await supabase
    .from('profiles')
    .select('id, username, freefire_uid, game_nickname, account_status')
    .or(`username.eq.${queryTerm},freefire_uid.eq.${queryTerm}`)
    .maybeSingle();

  if (!candidate) {
    return NextResponse.json({ error: 'No player found with that username or Free Fire UID' }, { status: 404 });
  }
  if (candidate.account_status !== 'active') {
    return NextResponse.json({ error: 'Invited player account is suspended or banned' }, { status: 400 });
  }
  if (!candidate.freefire_uid || !candidate.game_nickname) {
    return NextResponse.json(
      { error: 'Player must configure their Free Fire UID and nickname in their profile first' },
      { status: 400 }
    );
  }

  const { data: member, error } = await supabase
    .from('team_members')
    .insert({
      tournament_id: tournamentId,
      team_id: teamId,
      user_id: candidate.id,
      role: 'member',
      freefire_uid_snapshot: candidate.freefire_uid,
      game_nickname_snapshot: candidate.game_nickname,
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ member }, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Supabase not configured' }, { status: 503 });

  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const memberId = request.nextUrl.searchParams.get('memberId');
  if (!memberId || !isUuid(memberId)) {
    return NextResponse.json({ error: 'Valid memberId UUID is required' }, { status: 400 });
  }

  const { data: memberRow } = await supabase
    .from('team_members')
    .select('id, team_id')
    .eq('id', memberId)
    .maybeSingle();

  const { data: teamRow } = memberRow
    ? await supabase
        .from('teams')
        .select('captain_id')
        .eq('id', memberRow.team_id)
        .maybeSingle()
    : { data: null };

  if (!memberRow || !teamRow || teamRow.captain_id !== auth.user.id) {
    return NextResponse.json({ error: 'Only the team captain can remove roster members' }, { status: 403 });
  }

  const { error } = await supabase.from('team_members').delete().eq('id', memberId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ removed: true });
}
