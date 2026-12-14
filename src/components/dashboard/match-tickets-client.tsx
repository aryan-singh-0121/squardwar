'use client';

import { useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { Ticket, Key, Lock, Copy, Sparkles, Clock, Crown, ShieldCheck, Coins } from 'lucide-react';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { Link } from '@/i18n/navigation';
import {
  ARENAX_CHARACTERS,
  optimizeStaticAssetPath,
  resolveTournamentPoster,
} from '@/lib/utilities/posters';
import { SegmentedHudCountdown } from '@/components/animations/tournament-hud';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export interface TicketViewItem {
  id: string;
  ticketCode: string;
  status: string;
  issuedAt: string;
  tournamentTitleEn: string;
  tournamentTitleHi: string;
  teamName: string;
  matchId: string | null;
  matchNumber: number | null;
  map: string;
  gameMode: string;
  posterUrl: string | null;
  iconUrl: string | null;
  scheduledAt: string | null;
  roomReleaseAt: string | null;
  winningPrizeTokens: number;
  highlightsEn: string;
}

export function MatchTicketsClient({ tickets }: { tickets: TicketViewItem[] }) {
  const locale = useLocale();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [secrets, setSecrets] = useState<Record<string, { roomId: string; roomPassword: string }>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  // Trigger 20-min reminder sync while player is checking tickets
  useEffect(() => {
    fetch('/api/v1/cron/match-reminders', { method: 'POST' }).catch(() => {});
  }, []);

  const revealRoom = async (matchId: string) => {
    setLoadingId(matchId);
    try {
      const res = await fetch(`/api/v1/matches/${matchId}/room`, {
        method: 'POST',
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Room details not released yet.');
        return;
      }
      setSecrets((prev) => ({
        ...prev,
        [matchId]: { roomId: data.roomId, roomPassword: data.roomPassword },
      }));
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="ax-ff-frame flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <h1 className="flex items-center gap-2.5 font-display text-3xl font-bold text-white">
            <Ticket className="h-7 w-7 text-amber-400" />
            <span className="ax-booyah-text uppercase">Booyah! VIP Match Tickets Vault</span>
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Approved entries unlock golden VIP boarding passes with live 1-hour entry countdowns, 20-minute push alerts,
            and Room ID &amp; Password delivery.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/dashboard/matches">Assigned Rooms</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/dashboard/registrations">My Registrations</Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/dashboard/history">Past Match History</Link>
            </Button>
          </div>
        </div>
        <img
          src={ARENAX_CHARACTERS.queen}
          alt="Ticket Keeper"
          className="h-12 w-12 rounded-xl border border-amber-400/70 bg-slate-950 object-cover"
        />
      </div>

      {tickets.length === 0 ? (
        <Card className="ax-ff-frame">
          <CardContent className="py-12 text-center text-sm text-slate-300">
            No active match tickets yet. Pay the tournament QR &amp; submit your Free Fire IGN/UID — once verified
            (usually under 10 minutes), your VIP Pass appears here!
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {tickets.map((tkt) => {
            const startMs = tkt.scheduledAt ? new Date(tkt.scheduledAt).getTime() : 0;
            const msUntilStart = startMs > 0 ? startMs - nowMs : 0;
            const inOneHourEntryWindow = startMs > 0 && msUntilStart > 0 && msUntilStart <= 3_600_000;
            const revealed = tkt.matchId ? secrets[tkt.matchId] : undefined;
            const poster = optimizeStaticAssetPath(
              resolveTournamentPoster(tkt.posterUrl, tkt.gameMode, tkt.map)
            );
            const iconSrc = optimizeStaticAssetPath(tkt.iconUrl) || ARENAX_CHARACTERS.captain;

            return (
              <div
                key={tkt.id}
                className="ax-ff-frame ax-ff-ember-glow relative overflow-hidden rounded-2xl transition-all duration-200"
              >
                {/* Ticket Top Banner */}
                <div className="relative h-40 w-full overflow-hidden">
                  <img
                    src={poster}
                    alt={tkt.tournamentTitleEn}
                    width={720}
                    height={405}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#08090F] via-[#08090F]/55 to-transparent" />
                  <div className="absolute top-3.5 left-4 flex flex-wrap items-center gap-2">
                    <Badge variant="success">
                      <ShieldCheck className="mr-1 h-3 w-3" />
                      {tkt.status.toUpperCase()} PASS
                    </Badge>
                    <Badge variant="warning" className="font-mono font-bold">
                      {tkt.ticketCode}
                    </Badge>
                  </div>
                  <img
                    src={iconSrc}
                    alt="Match Character"
                    width={48}
                    height={48}
                    loading="lazy"
                    decoding="async"
                    className="absolute right-4 bottom-3 h-12 w-12 rounded-xl border-2 border-amber-400 bg-slate-950 object-cover shadow-xl"
                  />
                  <div className="absolute bottom-3 left-4">
                    <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-amber-300">
                      {tkt.map} &bull; {tkt.gameMode.replace('_', ' ').toUpperCase()}
                    </p>
                    <h2 className="font-display text-2xl font-black text-white">
                      {pickLocalized(locale, tkt.tournamentTitleEn, tkt.tournamentTitleHi)}
                      {tkt.matchNumber ? ` — Match #${tkt.matchNumber}` : ''}
                    </h2>
                  </div>
                </div>

                {/* VIP Boarding Pass Divider Line */}
                <div className="relative my-1 border-t border-dashed border-amber-400/35">
                  <span className="absolute -top-2.5 -left-2.5 h-5 w-5 rounded-full bg-[#08090F]" />
                  <span className="absolute -top-2.5 -right-2.5 h-5 w-5 rounded-full bg-[#08090F]" />
                </div>

                {/* Body */}
                <div className="space-y-4 p-5">
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs">
                    <div>
                      <p className="text-slate-400 uppercase">Registered Squad</p>
                      <p className="mt-0.5 flex items-center gap-1.5 font-display text-base font-bold text-white">
                        <Crown className="h-4 w-4 text-amber-400" />
                        {tkt.teamName}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-slate-400 uppercase">Grand Prize Pool</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 font-display text-base font-bold text-amber-300">
                        <Coins className="h-4 w-4" />
                        {tkt.winningPrizeTokens} Tokens
                      </p>
                    </div>
                  </div>

                  {tkt.scheduledAt && (
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="flex items-center gap-1.5 text-xs text-slate-300">
                        <Clock className="h-4 w-4 text-amber-400" />
                        Start: {formatDateTime(tkt.scheduledAt, locale)}
                      </span>
                      {inOneHourEntryWindow && (
                        <SegmentedHudCountdown targetIso={tkt.scheduledAt} label="ENTRY COUNTDOWN" />
                      )}
                    </div>
                  )}

                  {tkt.highlightsEn && (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-100">
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span>{tkt.highlightsEn}</span>
                    </div>
                  )}

                  {!tkt.matchId ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300">
                      VIP Pass active. Room credentials unlock automatically once the admin assigns Match Room #1.
                    </div>
                  ) : revealed ? (
                    <div className="grid gap-3 rounded-xl border-2 border-emerald-400/50 bg-emerald-500/10 p-4 sm:grid-cols-2">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-mono text-[10px] font-bold uppercase text-emerald-300">CUSTOM ROOM ID</p>
                          <p className="font-mono text-xl font-black text-white">{revealed.roomId}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            navigator.clipboard.writeText(revealed.roomId);
                            toast.success('Room ID copied');
                          }}
                        >
                          <Copy className="h-4 w-4 text-emerald-300" />
                        </Button>
                      </div>
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-mono text-[10px] font-bold uppercase text-emerald-300">ROOM PASSWORD</p>
                          <p className="font-mono text-xl font-black text-white">{revealed.roomPassword}</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            navigator.clipboard.writeText(revealed.roomPassword);
                            toast.success('Password copied');
                          }}
                        >
                          <Copy className="h-4 w-4 text-emerald-300" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-slate-950/80 p-3.5">
                      <span className="flex items-center gap-1.5 text-xs text-slate-300">
                        <Lock className="h-3.5 w-3.5 text-amber-400" />
                        {tkt.roomReleaseAt
                          ? `Room unlocks at ${formatDateTime(tkt.roomReleaseAt, locale)}`
                          : 'Room unlocks prior to start'}
                      </span>
                      <Button
                        size="sm"
                        className="ax-ff-btn-gold border-0"
                        disabled={loadingId === tkt.matchId}
                        onClick={() => revealRoom(tkt.matchId!)}
                      >
                        <Key className="h-3.5 w-3.5" />
                        <span>{loadingId === tkt.matchId ? 'Checking...' : 'Unlock Room ID & Pass'}</span>
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
