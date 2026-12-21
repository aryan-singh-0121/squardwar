'use client';

/**
 * File: src/components/tournament/tournament-room-access-card.tsx
 * Kya Kam Hai (Job): Tournament UI component (tournament-room-access-card) managing cards, filters, countdowns, or seat maps.
 * Controls Features: @/i18n/navigation, @/features/tournaments/room-access, @/components/ui/badge.
 * Additional Controls: @/components/animations/tournament-hud.
 * Exports: TournamentRoomAccessCard.
 * Dependencies: react, lucide-react, @/i18n/navigation, sonner, @/features/tournaments/room-access (+2 more).
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { CalendarClock, Check, CheckCircle2, Copy, KeyRound, Lock } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { toast } from 'sonner';
import type { PlayerRoomAccessView } from '@/features/tournaments/room-access';
import { Badge } from '@/components/ui/badge';
import { useLiveNowMs } from '@/components/animations/tournament-hud';

function formatIst(iso: string | null, locale: string, timeZone: string): string {
  if (!iso) return 'TBA';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'TBA';
  return (
    dt.toLocaleString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
      timeZone: timeZone || 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}

export function TournamentRoomAccessCard({
  access,
  timezone,
  locale,
}: {
  access: PlayerRoomAccessView;
  timezone: string;
  locale: string;
}) {
  const router = useRouter();
  const [copiedKey, setCopiedKey] = useState<'id' | 'pass' | null>(null);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const nowMs = useLiveNowMs();
  const scheduledMs = access.scheduledAt ? Date.parse(access.scheduledAt) : NaN;
  const matchStarted =
    access.matchStatus === 'live' ||
    access.matchStatus === 'completed' ||
    access.matchStatus === 'cancelled' ||
    (Number.isFinite(scheduledMs) && nowMs >= scheduledMs);

  useEffect(() => {
    if (!access.isJoined || access.roomVisible || !access.releaseAt) return;
    const releaseMs = new Date(access.releaseAt).getTime();
    if (Number.isNaN(releaseMs)) return;

    const tick = () => {
      const diff = Math.max(0, Math.floor((releaseMs - Date.now()) / 1000));
      setRemainingSec(diff);
      if (diff === 0) {
        router.refresh();
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [access.isJoined, access.releaseAt, access.roomVisible, router]);

  if (!access.isJoined) return null;

  const copyField = (value: string | null, field: 'id' | 'pass', label: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(field);
    toast.success(`${label} copied`);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const formatRemaining = (sec: number): string => {
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (hrs > 0) return `${hrs}h ${mins}m ${s}s`;
    return `${mins}m ${String(s).padStart(2, '0')}s`;
  };

  return (
    <div className="rounded-2xl border border-emerald-500/40 bg-gradient-to-br from-emerald-950/35 via-slate-950/95 to-slate-900/90 p-4 shadow-[0_14px_40px_rgba(16,185,129,0.12)] sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="success" className="gap-1">
            <CheckCircle2 className="h-3 w-3" />
            Joined • Seat #{access.joinedSeat ?? 1}
          </Badge>
          {access.playerIgn && (
            <span className="text-xs font-semibold text-white">
              {access.playerIgn}
            </span>
          )}
          {access.playerUid && (
            <span className="font-mono text-[11px] text-cyan-300">
              UID: {access.playerUid}
            </span>
          )}
        </div>

        {!matchStarted && (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 text-xs font-medium text-amber-200">
            <CalendarClock className="h-3.5 w-3.5 text-amber-400" />
            Starts: {formatIst(access.scheduledAt, locale, timezone)}
          </span>
        )}
      </div>

      {access.roomVisible && access.roomId && access.roomPassword ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-400/35 bg-slate-950/85 px-3.5 py-2.5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Free Fire Room ID
              </p>
              <p className="font-mono text-lg font-extrabold tracking-wide text-white">
                {access.roomId}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyField(access.roomId, 'id', 'Room ID')}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 cursor-pointer"
            >
              {copiedKey === 'id' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'id' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-slate-950/85 px-3.5 py-2.5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                Room Password
              </p>
              <p className="font-mono text-lg font-extrabold tracking-wide text-white">
                {access.roomPassword}
              </p>
            </div>
            <button
              type="button"
              onClick={() => copyField(access.roomPassword, 'pass', 'Room Password')}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 cursor-pointer"
            >
              {copiedKey === 'pass' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedKey === 'pass' ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/75 px-3.5 py-2.5 text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-amber-400 shrink-0" />
            <span>
              {access.matchStatus === 'cancelled'
                ? 'Match cancelled. Entry refunded.'
                : access.matchStatus === 'completed'
                  ? 'Match ended.'
                  : access.roomConfigured
                    ? `Unlocks at ${formatIst(access.releaseAt, locale, timezone)}`
                    : 'Seat locked. Room ID appears before start.'}
            </span>
          </div>
          {remainingSec !== null && remainingSec > 0 && access.roomConfigured && (
            <span className="inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-200">
              <KeyRound className="h-3 w-3" />
              Unlocks in {formatRemaining(remainingSec)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
