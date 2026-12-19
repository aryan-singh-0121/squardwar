'use client';

import { useEffect, useState } from 'react';
import { Radio, Timer } from 'lucide-react';
import { LivePulseBeacon } from './motion-primitives';

const clockListeners = new Set<(nowMs: number) => void>();
let sharedClockTimer: ReturnType<typeof setInterval> | null = null;

function subscribeSharedClock(cb: (nowMs: number) => void): () => void {
  clockListeners.add(cb);
  if (typeof window !== 'undefined' && !sharedClockTimer) {
    sharedClockTimer = setInterval(() => {
      const now = Date.now();
      clockListeners.forEach((fn) => fn(now));
    }, 15_000);
  }
  return () => {
    clockListeners.delete(cb);
    if (clockListeners.size === 0 && sharedClockTimer) {
      clearInterval(sharedClockTimer);
      sharedClockTimer = null;
    }
  };
}

function useLiveNowMs(initialNowMs?: number): number {
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());

  useEffect(() => {
    return subscribeSharedClock(setNowMs);
  }, []);

  return nowMs;
}

export function computeHourMinuteCountdown(targetIso: string, nowMs: number, createdAtIso?: string) {
  const targetMs = Date.parse(targetIso);
  const diff = Number.isFinite(targetMs) ? Math.max(0, targetMs - nowMs) : 0;
  const elapsedMs = Number.isFinite(targetMs) ? Math.max(0, nowMs - targetMs) : 0;
  const totalMinutes = diff > 0 ? Math.max(1, Math.ceil(diff / 60_000)) : 0;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const elapsedTotalMinutes = elapsedMs > 0 ? Math.floor(elapsedMs / 60_000) : 0;
  const elapsedHours = Math.floor(elapsedTotalMinutes / 60);
  const elapsedMinutes = elapsedTotalMinutes % 60;
  const isCritical = diff > 0 && diff <= 3_600_000;
  const isUrgent = diff > 0 && diff <= 900_000;

  const createdMs = createdAtIso ? Date.parse(createdAtIso) : NaN;
  const scheduleSpanMs =
    Number.isFinite(createdMs) && Number.isFinite(targetMs) && targetMs > createdMs
      ? Math.max(1_800_000, targetMs - createdMs)
      : Math.max(24 * 3_600_000, diff || 1);
  const remainingPct =
    diff > 0 ? Math.min(100, Math.max(8, Math.round((diff / scheduleSpanMs) * 100))) : 100;

  const humanRemaining =
    diff === 0
      ? elapsedTotalMinutes > 0
        ? elapsedHours > 0
          ? `Live ${elapsedHours}h ${elapsedMinutes}m`
          : `Live ${elapsedMinutes}m`
        : 'Live now'
      : hours > 0
        ? `Starts in ${hours}h ${minutes}m`
        : `Starts in ${minutes}m`;

  return { diff, hours, minutes, isCritical, isUrgent, remainingPct, humanRemaining };
}

export function TournamentCountdown({
  targetIso,
  createdAtIso,
  label,
  initialNowMs,
}: {
  targetIso: string;
  createdAtIso?: string;
  label?: string;
  initialNowMs?: number;
}) {
  const nowMs = useLiveNowMs(initialNowMs);
  const { diff, hours, minutes, isCritical, isUrgent, remainingPct, humanRemaining } =
    computeHourMinuteCountdown(targetIso, nowMs, createdAtIso);

  const isStarted = diff === 0;
  const pad = (n: number) => String(n).padStart(2, '0');
  const segments = [
    { val: pad(hours), unit: 'HR' },
    { val: pad(minutes), unit: 'MIN' },
  ];

  return (
    <div
      className={`flex w-full flex-col gap-2 rounded-xl border p-2.5 text-xs transition-colors ${
        isStarted
          ? 'border-emerald-400/30 bg-gradient-to-br from-emerald-950/35 via-[#0B121F] to-[#070B14]'
          : isUrgent
            ? 'border-rose-400/35 bg-gradient-to-br from-rose-950/30 via-[#0C1220] to-[#070B14]'
            : 'border-sky-400/20 bg-[#070B14]/85'
      }`}
      suppressHydrationWarning
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {isStarted ? (
            <>
              <LivePulseBeacon color="bg-emerald-400" />
              <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                STARTED / LIVE
              </span>
            </>
          ) : (
            <>
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                  isUrgent
                    ? 'border-rose-400/40 bg-rose-500/15 text-rose-300'
                    : 'border-sky-400/35 bg-sky-500/12 text-sky-300'
                }`}
              >
                <Timer className={`h-3 w-3 ${isUrgent ? 'motion-safe:animate-pulse' : ''}`} />
              </span>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider ${
                  isUrgent ? 'text-rose-300' : 'text-sky-300'
                }`}
              >
                {label || 'Starts In'}
              </span>
            </>
          )}
        </div>
        <span
          className={`font-mono text-[11px] font-semibold ${
            isStarted ? 'text-emerald-200' : isUrgent ? 'text-amber-200' : 'text-sky-200'
          }`}
          suppressHydrationWarning
        >
          {humanRemaining}
        </span>
      </div>

      <div className="flex items-center justify-between gap-1.5" suppressHydrationWarning>
        {segments.map((seg, idx) => (
          <div key={seg.unit} className="flex min-w-0 flex-1 items-center gap-1.5">
            <span
              className={`flex w-full items-baseline justify-center gap-1 rounded-lg border px-2 py-1.5 font-mono tabular-nums transition-colors ${
                isStarted
                  ? 'border-emerald-400/25 bg-emerald-950/35 text-emerald-100'
                  : idx === 1 && isCritical
                    ? 'border-rose-400/45 bg-rose-500/15 text-white'
                    : 'border-white/10 bg-[#0E1526] text-slate-100'
              }`}
              suppressHydrationWarning
            >
              <span className="text-sm font-extrabold leading-none" suppressHydrationWarning>
                {seg.val}
              </span>
              <span className="text-[10px] font-bold uppercase text-slate-400">{seg.unit}</span>
            </span>
            {idx === 0 && (
              <span
                className={`shrink-0 font-mono text-xs font-bold ${
                  isStarted ? 'text-emerald-400' : 'text-sky-400'
                }`}
              >
                :
              </span>
            )}
          </div>
        ))}
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]" title={humanRemaining}>
        <div
          className={`h-full rounded-full transition-all duration-1000 ${
            isStarted
              ? 'bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400'
              : isUrgent
                ? 'bg-gradient-to-r from-rose-500 via-amber-400 to-orange-300 motion-safe:animate-pulse'
                : 'bg-gradient-to-r from-sky-400 via-cyan-400 to-emerald-400'
          }`}
          style={{ width: `${remainingPct}%` }}
        />
      </div>
    </div>
  );
}

export function LiveBroadcastTicker({
  items,
  liveCount = 0,
}: {
  items: string[];
  liveCount?: number;
}) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (items.length <= 1) return;
    const timer = setInterval(() => {
      setIndex((i) => (i + 1) % items.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [items.length]);

  if (items.length === 0) return null;

  return (
    <div className="relative overflow-hidden border-b border-white/[0.08] bg-[#06090F]/95 px-4 py-2.5 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <div className="inline-flex shrink-0 items-center gap-2 rounded-md border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 text-rose-300">
            <LivePulseBeacon color="bg-rose-500" label={liveCount > 0 ? `${liveCount} LIVE` : 'ARENA FEED'} />
          </div>

          <div className="relative h-6 min-w-0 flex-1 overflow-hidden">
            <p className="truncate text-xs font-semibold tracking-wide text-slate-200 transition-opacity duration-200 sm:text-sm">
              {items[index]}
            </p>
          </div>
        </div>

        <div className="hidden items-center gap-1.5 font-mono text-xs text-cyan-300 sm:flex">
          <Radio className="h-3.5 w-3.5" />
          <span>24/7 CUSTOM LOBBIES</span>
        </div>
      </div>
    </div>
  );
}

export function SegmentedHudCountdown({
  targetIso,
  createdAtIso,
  label = 'COUNTDOWN',
  initialNowMs,
}: {
  targetIso: string;
  createdAtIso?: string;
  label?: string;
  initialNowMs?: number;
}) {
  const nowMs = useLiveNowMs(initialNowMs);
  const { diff, hours, minutes, isCritical, isUrgent, remainingPct, humanRemaining } =
    computeHourMinuteCountdown(targetIso, nowMs, createdAtIso);
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div
      className={`ax-ff-countdown-segment inline-flex flex-col items-center rounded-xl px-4 py-2.5 ${
        isCritical ? 'border-rose-500/55' : ''
      }`}
      suppressHydrationWarning
    >
      <div
        className={`mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest ${
          diff === 0 ? 'text-emerald-300' : isCritical ? 'text-rose-300' : 'text-amber-300'
        }`}
      >
        <Timer className={`h-3.5 w-3.5 ${diff > 0 && isUrgent ? 'motion-safe:animate-pulse' : ''}`} />
        <span>
          {diff === 0
            ? `STARTED • ${humanRemaining}`
            : `${label} (${hours > 0 ? `${hours}h ${minutes}m left` : `${minutes}m left`})`}
        </span>
      </div>
      <div className="flex items-center gap-3 font-mono text-white tabular-nums" suppressHydrationWarning>
        <div className="flex flex-col items-center">
          <span className="text-xl font-black leading-none sm:text-2xl" suppressHydrationWarning>{pad(hours)}</span>
          <span className="mt-1 text-[9px] font-bold tracking-widest text-slate-400">HOURS</span>
        </div>
        <span className={`text-xl font-black ${diff === 0 ? 'text-emerald-400' : 'text-amber-400'}`}>:</span>
        <div className="flex flex-col items-center">
          <span
            className={`text-xl font-black leading-none sm:text-2xl ${
              diff === 0 ? 'text-emerald-300' : isCritical ? 'text-rose-300' : 'text-amber-300'
            }`}
            suppressHydrationWarning
          >
            {pad(minutes)}
          </span>
          <span className="mt-1 text-[9px] font-bold tracking-widest text-slate-400">MINUTES</span>
        </div>
      </div>
      {diff === 0 ? (
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-mono text-[11px] font-extrabold tracking-wider text-emerald-200">
          <LivePulseBeacon color="bg-emerald-400" />
          <span>TOURNAMENT STARTED</span>
        </div>
      ) : (
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90" title={humanRemaining}>
          <div
            className={`h-full rounded-full transition-all duration-1000 ${
              isUrgent
                ? 'bg-gradient-to-r from-rose-500 via-amber-400 to-yellow-300 motion-safe:animate-pulse'
                : 'bg-gradient-to-r from-rose-500 via-amber-400 to-yellow-300'
            }`}
            style={{ width: `${remainingPct}%` }}
          />
        </div>
      )}
    </div>
  );
}
