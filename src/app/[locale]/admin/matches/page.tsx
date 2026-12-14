import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAdminRoomSecretsMap } from '@/features/tournaments/room-secrets';
import { getAllPauseStates } from '@/features/tournaments/pause-state';
import { AdminMatchManager } from '@/components/admin/match-manager';
import type { Tournament } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminMatchesPage() {
  const client = createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());

  const [{ data: tournaments }, { data: matches }, { data: approvedTeams }, { data: players }, roomSecretsMap, pauseStatesMap] = client
    ? await Promise.all([
        client.from('tournaments').select('*').order('created_at', { ascending: false }).limit(40),
        client
          .from('matches')
          .select('*, tournaments(title_en, winning_prize_tokens), match_teams(team_id)')
          .order('scheduled_at', { ascending: false })
          .limit(40),
        client
          .from('registrations')
          .select('id, tournament_id, team_id, status, seat_number, submitted_ff_ign, submitted_ff_uid, teams(id, team_name)')
          .in('status', ['approved', 'pending'])
          .order('submitted_at', { ascending: false })
          .limit(100),
        client
          .from('profiles')
          .select('id, username, game_nickname, freefire_uid')
          .order('created_at', { ascending: false })
          .limit(60),
        getAdminRoomSecretsMap(),
        getAllPauseStates(),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, {}, {}];

  return (
    <AdminMatchManager
      tournaments={(tournaments ?? []) as Tournament[]}
      matches={(matches ?? []) as never[]}
      approvedTeams={(approvedTeams ?? []) as never[]}
      players={(players ?? []) as Array<{ id: string; username: string; game_nickname: string | null; freefire_uid: string | null }>}
      roomSecretsMap={roomSecretsMap}
      pauseStatesMap={pauseStatesMap}
    />
  );
}
