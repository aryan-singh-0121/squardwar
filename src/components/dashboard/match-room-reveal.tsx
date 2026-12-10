'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { toast } from 'sonner';
import { Key, Lock, ShieldAlert, Copy } from 'lucide-react';
import { formatDateTime, pickLocalized } from '@/lib/utilities/cn';
import { Link } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface MatchAssignment {
  matchId: string;
  matchNumber: number;
  map: string;
  scheduledAt: string;
  roomReleaseAt: string;
  status: string;
  tournamentTitleEn: string;
  tournamentTitleHi: string;
  teamName: string;
  registrationStatus: string;
}

export function MatchRoomRevealList({ matches }: { matches: MatchAssignment[] }) {
  const locale = useLocale();
  const t = useTranslations('dashboard.room');
  const [secrets, setSecrets] = useState<Record<string, { roomId: string; roomPassword: string }>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

  // Sync automatic T-20m room release & notifications when player opens Matches view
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
        toast.error(data.error || 'Room credentials are not accessible yet.');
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
        <span className="text-xs font-semibold text-slate-300">Match Rooms &amp; Registrations</span>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" asChild>
            <Link href="/dashboard/tickets">VIP Match Tickets</Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href="/dashboard/registrations">My Registrations</Link>
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-cyan-400/25 bg-cyan-500/10 p-3 text-xs text-cyan-200">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>{t('securityNotice')}</span>
      </div>

      {matches.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-slate-400">
            No upcoming custom matches assigned to your approved teams yet.
          </CardContent>
        </Card>
      ) : (
        matches.map((m) => {
          const revealed = secrets[m.matchId];
          const releaseReady = new Date() >= new Date(m.roomReleaseAt);
          return (
            <Card key={m.matchId}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>
                    {pickLocalized(locale, m.tournamentTitleEn, m.tournamentTitleHi)} — Match #{m.matchNumber}
                  </CardTitle>
                  <CardDescription>
                    Team: {m.teamName} • Map: {m.map} • Starts {formatDateTime(m.scheduledAt, locale)}
                  </CardDescription>
                </div>
                <Badge>{m.status}</Badge>
              </CardHeader>
              <CardContent>
                {revealed ? (
                  <div className="grid gap-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4 sm:grid-cols-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-emerald-300">{t('roomId')}</p>
                        <p className="font-mono text-lg font-bold text-white">{revealed.roomId}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          navigator.clipboard.writeText(revealed.roomId);
                          toast.success('Room ID copied');
                        }}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs text-emerald-300">{t('roomPassword')}</p>
                        <p className="font-mono text-lg font-bold text-white">{revealed.roomPassword}</p>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          navigator.clipboard.writeText(revealed.roomPassword);
                          toast.success('Room Password copied');
                        }}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-xs text-slate-400">
                      <Lock className="h-4 w-4 text-amber-400" />
                      {releaseReady
                        ? 'Credentials release window is open for approved participants.'
                        : t('locked', { time: formatDateTime(m.roomReleaseAt, locale) })}
                    </span>
                    <Button
                      size="sm"
                      disabled={loadingId === m.matchId || m.registrationStatus !== 'approved'}
                      onClick={() => revealRoom(m.matchId)}
                    >
                      <Key className="h-4 w-4" />
                      <span>{loadingId === m.matchId ? 'Verifying...' : t('reveal')}</span>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
