'use client';

/**
 * File: src/components/dashboard/match-tickets-client.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (match-tickets-client) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: @/lib/utilities/cn, @/i18n/navigation, @/features/tournaments/room-reveal-client.
 * Additional Controls: @/components/realtime/live-sync-listener, @/components/animations/tournament-hud, @/components/ui/card.
 * Exports: TicketViewItem, MatchTicketsClient.
 * Dependencies: react, next-intl, sonner, lucide-react, @/lib/utilities/cn (+6 more).
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useMemo, useRef } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { Key, Lock, Copy, Clock } from 'lucide-react';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { Link } from '@/i18n/navigation';
import { useMatchRoomReveal } from '@/features/tournaments/room-reveal-client';
import { LiveSyncListener } from '@/components/realtime/live-sync-listener';
import { useLiveNowMs } from '@/components/animations/tournament-hud';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export interface TicketViewItem {
  id: string;
  matchId: string | null;
  matchNumber: number | null;
  tournamentTitleEn: string;
  tournamentTitleHi: string;
  tournamentSlug?: string | null;
  map: string;
  gameMode: string;
  scheduledAt: string | null;
  roomReleaseAt: string | null;
  roomVisible?: boolean;
  roomId?: string | null;
  roomPassword?: string | null;
  roomConfigured?: boolean;
}

export function MatchTicketsClient({
  userId,
  tickets,
}: {
  userId?: string;
  tickets: TicketViewItem[];
}) {
  const locale = useLocale();
  const nowMs = useLiveNowMs();
  const { secrets, loadingId, revealRoom } = useMatchRoomReveal('Room details not released yet.');
  const autoCheckedRef = useRef<Set<string>>(new Set());

  const syncTargets = useMemo(
    () => [
      { table: 'matches' },
      ...(userId
        ? [{ table: 'match_tickets', filter: `user_id=eq.${userId}` }]
        : [{ table: 'match_tickets' }]),
    ],
    [userId]
  );

  useEffect(() => {
    const now = Date.now();
    for (const tkt of tickets) {
      if (tkt.roomVisible && tkt.roomId && tkt.roomPassword) continue;
      if (!tkt.matchId || secrets[tkt.matchId] || autoCheckedRef.current.has(tkt.matchId)) continue;
      const releaseMs = tkt.roomReleaseAt ? Date.parse(tkt.roomReleaseAt) : 0;
      const startMs = tkt.scheduledAt ? Date.parse(tkt.scheduledAt) : 0;
      if (tkt.roomConfigured && ((releaseMs > 0 && now >= releaseMs) || (startMs > 0 && now >= startMs))) {
        autoCheckedRef.current.add(tkt.matchId);
        void revealRoom(tkt.matchId);
      }
    }
  }, [tickets, secrets, revealRoom]);

  const copyValue = (value: string, label: string) => {
    navigator.clipboard.writeText(value);
    toast.success(`${label} copied`);
  };

  return (
    <div className="space-y-4">
      <LiveSyncListener targets={syncTargets} pollIntervalMs={20_000} />
      <div className="flex items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 font-display text-xl font-bold text-white sm:text-2xl">
          <Key className="h-5 w-5 text-amber-400" />
          <span>Joined Match Room ID &amp; Password</span>
        </h1>
        <span className="rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-xs font-semibold text-slate-300">
          {tickets.length} Joined
        </span>
      </div>

      {tickets.length === 0 ? (
        <Card className="ax-ff-frame">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-sm text-slate-300">No joined matches yet.</p>
            <Button size="sm" className="ax-ff-btn-gold border-0" asChild>
              <Link href="/tournaments">Browse Matches</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {tickets.map((tkt) => {
            const clientRevealed = tkt.matchId ? secrets[tkt.matchId] : undefined;
            const revealed =
              clientRevealed ??
              (tkt.roomVisible && tkt.roomId && tkt.roomPassword
                ? { roomId: tkt.roomId, roomPassword: tkt.roomPassword }
                : undefined);

            const scheduledMs = tkt.scheduledAt ? Date.parse(tkt.scheduledAt) : NaN;
            const hasStarted = Number.isFinite(scheduledMs) && nowMs >= scheduledMs;
            return (
              <Card key={tkt.id} className="ax-ff-frame rounded-2xl">
                <CardContent className="space-y-3 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate font-display text-lg font-bold text-white">
                        {pickLocalized(locale, tkt.tournamentTitleEn, tkt.tournamentTitleHi)}
                        {tkt.matchNumber ? ` #${tkt.matchNumber}` : ''}
                      </h2>
                      <p className="text-xs text-slate-400">
                        {tkt.map} &bull; {tkt.gameMode.replace('_', ' ').toUpperCase()}
                      </p>
                    </div>
                    {tkt.scheduledAt && !hasStarted && (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                        <Clock className="h-3.5 w-3.5 text-amber-400" />
                        {formatDateTime(tkt.scheduledAt, locale)}
                      </span>
                    )}
                  </div>

                  {!tkt.matchId ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5 text-xs text-slate-400">
                      Room ID appears once assigned.
                    </div>
                  ) : revealed ? (
                    <div className="grid gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 sm:grid-cols-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase text-emerald-300">Room ID</p>
                          <p className="truncate font-mono text-base font-black text-white">{revealed.roomId}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => copyValue(revealed.roomId, 'Room ID')}
                          aria-label="Copy Room ID"
                        >
                          <Copy className="h-4 w-4 text-emerald-300" />
                        </Button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase text-emerald-300">Password</p>
                          <p className="truncate font-mono text-base font-black text-white">{revealed.roomPassword}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => copyValue(revealed.roomPassword, 'Password')}
                          aria-label="Copy Password"
                        >
                          <Copy className="h-4 w-4 text-emerald-300" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2.5">
                      <span className="flex items-center gap-1.5 text-xs text-slate-300">
                        <Lock className="h-3.5 w-3.5 text-amber-400" />
                        {tkt.roomReleaseAt
                          ? `Unlocks ${formatDateTime(tkt.roomReleaseAt, locale)}`
                          : 'Unlocks before match start'}
                      </span>
                      <Button
                        size="sm"
                        className="ax-ff-btn-gold border-0"
                        disabled={loadingId === tkt.matchId}
                        onClick={() => revealRoom(tkt.matchId!)}
                      >
                        <Key className="h-3.5 w-3.5" />
                        <span>{loadingId === tkt.matchId ? 'Checking...' : 'Show Room'}</span>
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
