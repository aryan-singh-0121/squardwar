/**
 * File: src/app/[locale]/admin/tournaments/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/tournaments.
 * Controls Features: Encrypted Custom Room ID & Password reveal.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminTournamentsPage.
 * Tables: tournaments, matches, registrations.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAdminRoomSecretsMap } from '@/features/tournaments/room-secrets';
import { getAllPauseStates } from '@/features/tournaments/pause-state';
import { AdminTournamentManager } from '@/components/admin/tournament-manager';
import type { Tournament } from '@/types/database';

export const dynamic = 'force-dynamic';

export default async function AdminTournamentsPage() {
  const db = createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());

  const [{ data: tournamentRows }, { data: matchRows }, { data: regRows }, secretsMap, pauseStatesMap] = db
    ? await Promise.all([
        db.from('tournaments').select('*').order('created_at', { ascending: false }).limit(40),
        db
          .from('matches')
          .select('id, tournament_id, match_number, status, scheduled_at, room_release_at')
          .order('match_number', { ascending: true })
          .limit(100),
        db
          .from('registrations')
          .select('tournament_id, status, payment_amount, payment_status')
          .eq('status', 'approved')
          .limit(500),
        getAdminRoomSecretsMap(),
        getAllPauseStates(),
      ])
    : [
        { data: [] },
        { data: [] },
        { data: [] },
        {} as Awaited<ReturnType<typeof getAdminRoomSecretsMap>>,
        {} as Awaited<ReturnType<typeof getAllPauseStates>>,
      ];

  const feeByTournamentId = new Map<string, number>();
  for (const t of tournamentRows ?? []) {
    feeByTournamentId.set(String(t.id), Number(t.entry_fee ?? 0));
  }

  const confirmedStatsByTournament: Record<string, { joinedCount: number; totalCollected: number }> = {};
  for (const r of regRows ?? []) {
    const tid = String(r.tournament_id ?? '');
    if (!tid || r.payment_status === 'refunded') continue;
    const fee = feeByTournamentId.get(tid) ?? 0;
    const amt = Math.max(0, Number(r.payment_amount ?? 0));
    if (fee > 0 && (r.payment_status !== 'verified' || amt <= 0)) continue;
    if (!confirmedStatsByTournament[tid]) {
      confirmedStatsByTournament[tid] = { joinedCount: 0, totalCollected: 0 };
    }
    confirmedStatsByTournament[tid].joinedCount += 1;
    confirmedStatsByTournament[tid].totalCollected += amt;
  }

  const roomCredentialsByTournament: Record<
    string,
    {
      matchId: string;
      room_id: string;
      room_password: string;
      releaseMode: 'now' | 'before_match';
      minutesBefore: number;
    }
  > = {};

  for (const m of matchRows ?? []) {
    const tid = String(m.tournament_id);
    const mid = String(m.id);
    if (!roomCredentialsByTournament[tid]) {
      const secret = secretsMap[mid];
      const scheduledMs = m.scheduled_at ? Date.parse(String(m.scheduled_at)) : NaN;
      const releaseMs = m.room_release_at ? Date.parse(String(m.room_release_at)) : NaN;
      const diffMins =
        Number.isFinite(scheduledMs) && Number.isFinite(releaseMs)
          ? Math.max(5, Math.min(60, Math.round((scheduledMs - releaseMs) / 60_000)))
          : 20;
      const isNow =
        m.status === 'room_released' ||
        m.status === 'live' ||
        (Number.isFinite(scheduledMs) && Number.isFinite(releaseMs) && scheduledMs <= releaseMs);
      if (secret) {
        roomCredentialsByTournament[tid] = {
          matchId: mid,
          room_id: secret.room_id,
          room_password: secret.room_password,
          releaseMode: isNow ? 'now' : 'before_match',
          minutesBefore: Number.isFinite(diffMins) && diffMins > 0 ? diffMins : 20,
        };
      }
    }
  }

  return (
    <AdminTournamentManager
      tournaments={(tournamentRows ?? []) as Tournament[]}
      roomCredentialsByTournament={roomCredentialsByTournament}
      pauseStatesMap={pauseStatesMap}
      confirmedStatsByTournament={confirmedStatsByTournament}
    />
  );
}
