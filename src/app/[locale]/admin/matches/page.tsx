/**
 * File: src/app/[locale]/admin/matches/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/matches.
 * Controls Features: Room seat booking, Team A/B selection & seat switching.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, TournamentMatchAnalytics, AdminMatchesPage.
 * Tables: tournaments, matches, registrations, profiles, token_transactions.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAdminRoomSecretsMap } from '@/features/tournaments/room-secrets';
import { getAllPauseStates } from '@/features/tournaments/pause-state';
import { AdminMatchManager } from '@/components/admin/match-manager';
import type { Tournament } from '@/types/database';

export const dynamic = 'force-dynamic';

export interface TournamentMatchAnalytics {
  joinedCount: number;
  paidCount: number;
  totalCollected: number;
  aCollected: number;
  arCollected: number;
  totalReleased: number;
}

export default async function AdminMatchesPage() {
  const client = createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());

  const [
    { data: tournaments },
    { data: matches },
    { data: approvedTeams },
    { data: players },
    { data: winTxRows },
    roomSecretsMap,
    pauseStatesMap,
  ] = client
    ? await Promise.all([
        client.from('tournaments').select('*').order('created_at', { ascending: false }).limit(40),
        client
          .from('matches')
          .select(
            '*, tournaments(title_en, winning_prize_tokens, entry_fee, maximum_slots, per_kill_tokens, mode, game_mode, status), match_teams(team_id)'
          )
          .order('scheduled_at', { ascending: false })
          .limit(40),
        client
          .from('registrations')
          .select(
            'id, tournament_id, team_id, status, seat_number, submitted_ff_ign, submitted_ff_uid, payment_amount, payment_status, payment_reference, teams(id, team_name)'
          )
          .in('status', ['approved', 'pending'])
          .order('submitted_at', { ascending: false })
          .limit(400),
        client
          .from('profiles')
          .select('id, username, game_nickname, freefire_uid')
          .order('created_at', { ascending: false })
          .limit(60),
        client
          .from('token_transactions')
          .select('tournament_id, direction, amount')
          .eq('tx_type', 'win_reward_credited')
          .order('created_at', { ascending: false })
          .limit(500),
        getAdminRoomSecretsMap(),
        getAllPauseStates(),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }, {}, {}];

  const tournamentAnalyticsMap: Record<string, TournamentMatchAnalytics> = {};
  const ensureAnalytics = (tId: string): TournamentMatchAnalytics => {
    if (!tournamentAnalyticsMap[tId]) {
      tournamentAnalyticsMap[tId] = {
        joinedCount: 0,
        paidCount: 0,
        totalCollected: 0,
        aCollected: 0,
        arCollected: 0,
        totalReleased: 0,
      };
    }
    return tournamentAnalyticsMap[tId];
  };

  for (const reg of approvedTeams ?? []) {
    const tId = String(reg.tournament_id ?? '');
    if (!tId) continue;
    const entry = ensureAnalytics(tId);
    entry.joinedCount += 1;
    const amt = Math.max(0, Number(reg.payment_amount ?? 0));
    if (amt > 0 && reg.payment_status === 'verified') {
      entry.paidCount += 1;
      entry.totalCollected += amt;
      if (reg.payment_reference === 'AR-TOKEN-ENTRY') {
        entry.arCollected += amt;
      } else {
        entry.aCollected += amt;
      }
    }
  }

  for (const tx of winTxRows ?? []) {
    const tId = String(tx.tournament_id ?? '');
    if (!tId) continue;
    const entry = ensureAnalytics(tId);
    const amt = Math.max(0, Number(tx.amount ?? 0));
    entry.totalReleased = Math.max(
      0,
      entry.totalReleased + (tx.direction === 'debit' ? -amt : amt)
    );
  }

  return (
    <AdminMatchManager
      tournaments={(tournaments ?? []) as Tournament[]}
      matches={(matches ?? []) as never[]}
      approvedTeams={(approvedTeams ?? []) as never[]}
      players={(players ?? []) as Array<{ id: string; username: string; game_nickname: string | null; freefire_uid: string | null }>}
      roomSecretsMap={roomSecretsMap}
      pauseStatesMap={pauseStatesMap}
      tournamentAnalyticsMap={tournamentAnalyticsMap}
    />
  );
}
