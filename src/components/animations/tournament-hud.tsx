'use client';

import { useEffect, useState } from 'react';
import { Radio, Timer } from 'lucide-react';
import { LivePulseBeacon } from './motion-primitives';

function useLiveNowMs(initialNowMs?: number): number {
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());

  useEffect(() => {
    const init = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearTimeout(init);
      clearInterval(interval);
    };
  }, []);

  return nowMs;
}

export function TournamentCountdown({
  targetIso,
  label,
  initialNowMs,
}: {
  targetIso: string;
  label?: string;
  initialNowMs?: number;
}) {
  const nowMs = useLiveNowMs(initialNowMs);

  const targetMs = Date.parse(targetIso);
  const diff = Number.isFinite(targetMs) ? Math.max(0, targetMs - nowMs) : 0;
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1000);
  const isCritical = diff > 0 && diff <= 3_600_000;
  const secProgressPct = diff > 0 ? Math.max(6, Math.round((seconds / 59) * 100)) : 0;

  const pad = (n: number) => String(n).padStart(2, '0');
  const segments = [
    { val: pad(days), unit: 'D' },
    { val: pad(hours), unit: 'H' },
    { val: pad(minutes), unit: 'M' },
    { val: pad(seconds), unit: 'S' },
  ];

  return (
    <div
      className="flex w-full flex-col gap-2 rounded-xl border border-rose-500/35 bg-gradient-to-br from-[#23101B]/95 via-[#170C17]/95 to-[#100A16] p-3 text-xs transition-colors"
      suppressHydrationWarning
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-rose-400/40 bg-rose-500/15 text-rose-300">
            <Timer className={`h-3 w-3 ${diff > 0 ? 'motion-safe:animate-pulse' : ''}`} />
          </span>
          {label && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
              {label}
            </span>
          )}
        </div>
        {diff === 0 && (
          <span className="rounded-md border border-emerald-500/40 bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-extrabold tracking-wider text-emerald-300">
            STARTED / LIVE
          </span>
        )}
      </div>

      {diff > 0 && (
        <>
          <div className="flex items-center justify-between gap-1" suppressHydrationWarning>
            {segments.map((seg, idx) => {
              const isSeconds = idx === 3;
              return (
                <div key={seg.unit} className="flex min-w-0 flex-1 items-center gap-1">
                  <span
                    className={`flex w-full items-baseline justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 font-mono tabular-nums transition-colors ${
                      isSeconds
                        ? isCritical
                          ? 'border-rose-400/70 bg-rose-500/35 text-white'
                          : 'border-rose-400/55 bg-rose-500/25 text-white'
                        : 'border-white/10 bg-[#0D101D]/90 text-slate-100'
                    }`}
                    suppressHydrationWarning
                  >
                    <span className="text-xs font-extrabold leading-none" suppressHydrationWarning>
                      {seg.val}
                    </span>
                    <span className="text-[9px] font-bold uppercase text-slate-400">{seg.unit}</span>
                  </span>
                  {idx < 3 && (
                    <span className="shrink-0 font-mono text-xs font-bold text-slate-500">:</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-rose-500 via-orange-400 to-amber-400 transition-all duration-700"
              style={{ width: `${secProgressPct}%` }}
            />
          </div>
        </>
      )}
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
    <div className="relative overflow-hidden border-b border-cyan-500/20 bg-[#040814]/95 px-4 py-2.5">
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
  label = 'COUNTDOWN',
  initialNowMs,
}: {
  targetIso: string;
  label?: string;
  initialNowMs?: number;
}) {
  const nowMs = useLiveNowMs(initialNowMs);

  const targetMs = Date.parse(targetIso);
  const diff = Number.isFinite(targetMs) ? Math.max(0, targetMs - nowMs) : 0;
  const totalHours = Math.floor(diff / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const isCritical = diff > 0 && diff <= 3_600_000;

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
        <Timer className={`h-3.5 w-3.5 ${diff > 0 ? 'motion-safe:animate-pulse' : ''}`} />
        <span>{diff === 0 ? 'STATUS' : label}</span>
      </div>
      {diff === 0 ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 font-mono text-xs font-extrabold tracking-wider text-emerald-200">
          <LivePulseBeacon color="bg-emerald-400" />
          <span>TOURNAMENT STARTED</span>
        </div>
      ) : (
      <div className="flex items-center gap-2 font-mono text-white tabular-nums" suppressHydrationWarning>
        <div className="flex flex-col items-center">
          <span className="text-xl font-black leading-none sm:text-2xl" suppressHydrationWarning>{pad(totalHours)}</span>
          <span className="mt-1 text-[9px] font-bold tracking-widest text-slate-400">HOURS</span>
        </div>
        <span className="text-xl font-black text-amber-400">:</span>
        <div className="flex flex-col items-center">
          <span className="text-xl font-black leading-none sm:text-2xl" suppressHydrationWarning>{pad(minutes)}</span>
          <span className="mt-1 text-[9px] font-bold tracking-widest text-slate-400">MINUTES</span>
        </div>
        <span className="text-xl font-black text-amber-400">:</span>
        <div className="flex flex-col items-center">
          <span
            className={`text-xl font-black leading-none sm:text-2xl ${isCritical ? 'text-rose-300' : 'text-amber-300'}`}
            suppressHydrationWarning
          >
            {pad(seconds)}
          </span>
          <span className="mt-1 text-[9px] font-bold tracking-widest text-slate-400">SECONDS</span>
        </div>
      </div>
      )}
      {diff > 0 && (
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-yellow-300 transition-all duration-700"
            style={{ width: `${Math.max(8, Math.round((seconds / 59) * 100))}%` }}
          />
        </div>
      )}
    </div>
  );
}
