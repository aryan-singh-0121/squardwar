/**
 * File: src/components/tournament/rankings-tables.tsx
 * Purpose: Tournament UI shared component handling lobby cards, filtering, seat maps, or enrollment.
 * Exports: DailyPlayerRankingsTable, TeamRankingsTable.
 * Key internal imports: @/features/results/service, @/lib/utilities/cn, @/lib/utilities/posters.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered on /, /tournaments, /[slug] detail pages, and mode-specific SEO landing views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { Trophy } from 'lucide-react';
import type {
  DailyLeaderboardPlayerRow,
  GlobalLeaderboardTeamRow,
} from '@/features/results/service';
import { pickLocalized } from '@/lib/utilities/cn';
import { resolveDefaultPlayerAvatar } from '@/lib/utilities/posters';

export function DailyPlayerRankingsTable({
  players,
  emptyLabel,
}: {
  players: DailyLeaderboardPlayerRow[];
  emptyLabel: string;
}) {
  if (players.length === 0) {
    return <p className="px-4 py-10 text-center text-sm text-slate-400">{emptyLabel}</p>;
  }

  return (
    <div>
      <div className="grid grid-cols-[2.75rem_1fr_3.5rem_4rem] items-center gap-2 border-b border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:grid-cols-[3rem_1fr_4.5rem_4.5rem_5rem] sm:px-5">
        <span>#</span>
        <span>Player</span>
        <span className="hidden text-right sm:block">Matches</span>
        <span className="text-right">Wins</span>
        <span className="text-right">Pts</span>
      </div>

      <div className="divide-y divide-white/[0.06]">
        {players.map((p, idx) => {
          const isTop3Winner = idx < 3 && p.wins > 0;
          const displayName = (p.game_nickname || p.username).trim();
          const avatarSrc = p.avatar_url || resolveDefaultPlayerAvatar(p.player_id || p.username);

          return (
            <div
              key={p.player_id}
              className={`grid grid-cols-[2.75rem_1fr_3.5rem_4rem] items-center gap-2 px-3.5 py-2.5 text-sm transition-colors hover:bg-white/[0.03] sm:grid-cols-[3rem_1fr_4.5rem_4.5rem_5rem] sm:px-5 ${
                isTop3Winner ? 'bg-sky-500/[0.04]' : ''
              }`}
            >
              <span
                className={`inline-flex items-center gap-1 font-mono text-xs font-bold tabular-nums sm:text-sm ${
                  isTop3Winner ? 'text-sky-300' : 'text-slate-400'
                }`}
              >
                {isTop3Winner && <Trophy className="h-3 w-3 shrink-0 text-amber-300" />}
                <span>#{idx + 1}</span>
              </span>

              <div className="flex min-w-0 items-center gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={avatarSrc}
                  alt={displayName}
                  width={28}
                  height={28}
                  loading="lazy"
                  decoding="async"
                  className="h-7 w-7 shrink-0 rounded-full border border-white/15 bg-slate-900 object-cover"
                />
                <span className="truncate text-[13px] font-medium text-white sm:text-sm">
                  {displayName}
                </span>
              </div>

              <span className="hidden text-right font-mono text-xs text-slate-400 tabular-nums sm:block">
                {p.matches_played}
              </span>

              <span className="text-right font-mono text-xs font-semibold text-emerald-300 tabular-nums sm:text-sm">
                {p.wins}
              </span>

              <span className="text-right font-display text-sm font-semibold text-white tabular-nums sm:text-base">
                {p.total_points}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TeamRankingsTable({
  teams,
  locale,
  emptyLabel,
}: {
  teams: GlobalLeaderboardTeamRow[];
  locale: string;
  emptyLabel: string;
}) {
  if (teams.length === 0) {
    return <p className="px-4 py-10 text-center text-sm text-slate-400">{emptyLabel}</p>;
  }

  return (
    <div>
      <div className="grid grid-cols-[2.75rem_1fr_3.5rem_4rem] items-center gap-2 border-b border-white/[0.08] bg-white/[0.02] px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 sm:grid-cols-[3rem_1fr_1fr_4.5rem_5rem] sm:px-5">
        <span>#</span>
        <span>Team</span>
        <span className="hidden sm:block">Tournament</span>
        <span className="text-right">Booyah</span>
        <span className="text-right">Pts</span>
      </div>

      <div className="divide-y divide-white/[0.06]">
        {teams.map((row, idx) => {
          const tr = Array.isArray(row.tournaments) ? row.tournaments[0] : row.tournaments;
          return (
            <div
              key={`${row.tournament_id}-${row.team_id}`}
              className="grid grid-cols-[2.75rem_1fr_3.5rem_4rem] items-center gap-2 px-3.5 py-2.5 text-sm transition-colors hover:bg-white/[0.03] sm:grid-cols-[3rem_1fr_1fr_4.5rem_5rem] sm:px-5"
            >
              <span className="font-mono text-xs font-bold text-sky-300 tabular-nums sm:text-sm">
                #{idx + 1}
              </span>

              <span className="truncate text-[13px] font-medium text-white sm:text-sm">
                {row.team_name}
                {row.team_tag ? <span className="ml-1 text-xs text-slate-400">[{row.team_tag}]</span> : null}
              </span>

              <span className="hidden truncate text-xs text-slate-400 sm:block">
                {tr ? pickLocalized(locale, tr.title_en, tr.title_hi) : '-'}
              </span>

              <span className="text-right font-mono text-xs font-semibold text-emerald-300 tabular-nums sm:text-sm">
                {row.booyahs}
              </span>

              <span className="text-right font-display text-sm font-semibold text-white tabular-nums sm:text-base">
                {row.total_points}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
