import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAdminRoomSecretsMap } from '@/features/tournaments/room-secrets';
import { getAllPauseStates } from '@/features/tournaments/pause-state';
import { AdminTournamentManager } from '@/components/admin/tournament-manager';
import type { Tournament } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminTournamentsPage() {
  const db = createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());

  const [{ data: tournamentRows }, { data: matchRows }, secretsMap, pauseStatesMap] = db
    ? await Promise.all([
        db.from('tournaments').select('*').order('created_at', { ascending: false }).limit(40),
        db
          .from('matches')
          .select('id, tournament_id, match_number')
          .order('match_number', { ascending: true })
          .limit(100),
        getAdminRoomSecretsMap(),
        getAllPauseStates(),
      ])
    : [
        { data: [] },
        { data: [] },
        {} as Awaited<ReturnType<typeof getAdminRoomSecretsMap>>,
        {} as Awaited<ReturnType<typeof getAllPauseStates>>,
      ];

  const roomCredentialsByTournament: Record<
    string,
    { matchId: string; room_id: string; room_password: string }
  > = {};

  for (const m of matchRows ?? []) {
    const tid = String(m.tournament_id);
    const mid = String(m.id);
    if (!roomCredentialsByTournament[tid]) {
      const secret = secretsMap[mid];
      if (secret) {
        roomCredentialsByTournament[tid] = {
          matchId: mid,
          room_id: secret.room_id,
          room_password: secret.room_password,
        };
      }
    }
  }

  return (
    <AdminTournamentManager
      tournaments={(tournamentRows ?? []) as Tournament[]}
      roomCredentialsByTournament={roomCredentialsByTournament}
      pauseStatesMap={pauseStatesMap}
    />
  );
}
