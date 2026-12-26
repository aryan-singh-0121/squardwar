'use client';

/**
 * File: src/components/animations/tournament-hud.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (tournament-hud) used across Squad War screens.
 * Controls Features: Match countdown HUD & IST start-time scheduler.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: useLiveNowMs, computeHourMinuteCountdown, TournamentCountdown, LiveBroadcastTicker, SegmentedHudCountdown.
 * Dependencies: react, lucide-react, ./motion-primitives.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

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
    }, 5_000);
  }
  return () => {
    clockListeners.delete(cb);
    if (clockListeners.size === 0 && sharedClockTimer) {
      clearInterval(sharedClockTimer);
      sharedClockTimer = null;
    }
  };
}

export function useLiveNowMs(initialNowMs?: number): number {
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());

  useEffect(() => {
    return subscribeSharedClock(setNowMs);
  }, []);

  return nowMs;
}

type CountdownTone = 'live' | 'urgent' | 'critical' | 'default';

function resolveCountdownTone(isStarted: boolean, isUrgent: boolean, isCritical: boolean): CountdownTone {
  if (isStarted) return 'live';
  if (isUrgent) return 'urgent';
  if (isCritical) return 'critical';
  return 'default';
}

function CountdownDigitPair({
  hoursStr,
  minutesStr,
  tone,
  size = 'card',
}: {
  hoursStr: string;
  minutesStr: string;
  tone: CountdownTone;
  size?: 'card' | 'hero';
}) {
  const tileTheme =
    tone === 'live'
      ? 'border-emerald-400/35 bg-gradient-to-b from-emerald-950/60 via-[#0a1622] to-[#060c14] shadow-[inset_0_1px_0_rgba(52,211,153,0.22),0_0_18px_-8px_rgba(16,185,129,0.55)]'
      : tone === 'urgent' || tone === 'critical'
        ? 'border-[#ff4d6d]/35 bg-[linear-gradient(180deg,rgba(255,77,109,0.14)_0%,rgba(14,17,28,0.94)_44%,rgba(8,10,18,0.98)_100%)] shadow-[inset_0_1px_0_rgba(255,143,163,0.34),0_10px_24px_-14px_rgba(255,77,109,0.62)]'
        : 'border-sky-400/30 bg-gradient-to-b from-sky-950/50 via-[#0c1526] to-[#070b14] shadow-[inset_0_1px_0_rgba(56,189,248,0.22),0_0_18px_-8px_rgba(14,165,233,0.45)]';

  const digitGlow =
    tone === 'live'
      ? 'text-white [text-shadow:0_0_14px_rgba(52,211,153,0.7)]'
      : tone === 'urgent' || tone === 'critical'
        ? 'text-white [text-shadow:0_0_16px_rgba(255,77,109,0.55)]'
        : 'text-white [text-shadow:0_0_14px_rgba(56,189,248,0.68)]';

  const unitTone =
    tone === 'live'
      ? 'text-emerald-300/85'
      : tone === 'urgent' || tone === 'critical'
        ? 'text-[#ff8fa3]'
        : 'text-sky-300/80';

  const colonDotCls =
    tone === 'live'
      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
      : tone === 'urgent' || tone === 'critical'
        ? 'bg-[#ff5d7a] shadow-[0_0_10px_rgba(255,93,122,0.88)]'
        : 'bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]';

  const topHighlightCls =
    tone === 'live'
      ? 'via-emerald-300/45'
      : tone === 'urgent' || tone === 'critical'
        ? 'via-[#ff8fa3]/55'
        : 'via-sky-300/40';

  const digitSizeCls =
    size === 'hero'
      ? 'text-2xl sm:text-[1.85rem] font-black tracking-wider'
      : 'text-base sm:text-[1.35rem] font-black tracking-wider';

  const blocks = [
    { val: hoursStr, unit: 'HR' },
    { val: minutesStr, unit: 'MIN' },
  ];

  return (
    <div
      className={`flex w-full items-center justify-between ${size === 'hero' ? 'gap-2' : 'gap-1.5 sm:gap-2'}`}
      suppressHydrationWarning
    >
      {blocks.map((seg, idx) => (
        <div
          key={seg.unit}
          className={`flex min-w-0 flex-1 items-center ${size === 'hero' ? 'gap-2' : 'gap-1.5 sm:gap-2'}`}
        >
          <div
            className={`relative flex w-full items-baseline justify-center overflow-hidden border ${
              size === 'hero'
                ? 'gap-1.5 rounded-xl px-2.5 py-2.5'
                : 'gap-1 rounded-lg px-1.5 py-1 sm:gap-1.5 sm:rounded-xl sm:px-2.5 sm:py-2'
            } font-mono tabular-nums transition-colors ${tileTheme}`}
            suppressHydrationWarning
          >
            {/* Top specular sheen & soft broadcast centerline */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent to-transparent ${topHighlightCls}`}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-2 top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-white/[0.08] to-transparent"
            />
            <span
              key={`${seg.unit}-${seg.val}`}
              className={`ax-countdown-digit relative z-10 font-display leading-none ${digitSizeCls} ${digitGlow}`}
              suppressHydrationWarning
            >
              {seg.val}
            </span>
            <span
              className={`relative z-10 font-extrabold uppercase ${
                size === 'hero'
                  ? 'text-[10px] tracking-[0.16em]'
                  : 'text-[8px] tracking-[0.12em] sm:text-[10px] sm:tracking-[0.16em]'
              } ${unitTone}`}
            >
              {seg.unit}
            </span>
          </div>
          {idx === 0 && (
            <span
              aria-hidden="true"
              className={`ax-countdown-colon flex shrink-0 flex-col items-center justify-center ${
                size === 'hero' ? 'gap-1.5 px-0.5' : 'gap-1 px-0 sm:gap-1.5 sm:px-0.5'
              }`}
            >
              <span
                className={`${size === 'hero' ? 'h-1.5 w-1.5' : 'h-1 w-1 sm:h-1.5 sm:w-1.5'} rounded-[2px] ${colonDotCls}`}
              />
              <span
                className={`${size === 'hero' ? 'h-1.5 w-1.5' : 'h-1 w-1 sm:h-1.5 sm:w-1.5'} rounded-[2px] ${colonDotCls}`}
              />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

function CountdownEnergyBar({
  remainingPct,
  tone,
  humanRemaining,
}: {
  remainingPct: number;
  tone: CountdownTone;
  humanRemaining: string;
}) {
  const fillGradient =
    tone === 'live'
      ? 'from-emerald-500 via-teal-400 to-cyan-300 shadow-[0_0_12px_rgba(16,185,129,0.65)]'
      : tone === 'urgent' || tone === 'critical'
        ? 'from-[#e11d48] via-[#ff4d6d] to-[#ff8fa3] shadow-[0_0_12px_rgba(255,77,109,0.6)]'
        : 'from-sky-500 via-cyan-400 to-emerald-400 shadow-[0_0_12px_rgba(56,189,248,0.55)]';

  const shimmerCls =
    tone === 'urgent' || tone === 'live' ? 'ax-countdown-shimmer-fast' : 'ax-countdown-shimmer';

  return (
    <div
      className="relative h-1 w-full overflow-hidden rounded-full bg-white/[0.08] ring-1 ring-white/[0.05] sm:h-1.5"
      title={humanRemaining}
    >
      <div
        className={`relative h-full overflow-hidden rounded-full bg-gradient-to-r transition-all duration-1000 ${fillGradient}`}
        style={{ width: `${remainingPct}%` }}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent ${shimmerCls}`}
        />
      </div>
    </div>
  );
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
  if (isStarted) {
    return null;
  }

  const tone = resolveCountdownTone(isStarted, isUrgent, isCritical);
  const isHot = isUrgent || isCritical;
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div
      className={`relative flex w-full flex-col gap-1.5 overflow-hidden rounded-lg border p-2 text-[11px] transition-colors sm:gap-2.5 sm:rounded-xl sm:p-3 sm:text-xs ${
        isStarted
          ? 'border-emerald-400/35 bg-gradient-to-br from-emerald-950/40 via-[#091522] to-[#06090f] shadow-[0_12px_28px_-18px_rgba(16,185,129,0.55)]'
          : isHot
            ? 'border-[#ff4d6d]/30 bg-[linear-gradient(135deg,rgba(255,77,109,0.10)_0%,rgba(11,14,24,0.96)_54%,rgba(7,9,15,0.98)_100%)] shadow-[0_14px_30px_-18px_rgba(255,77,109,0.58)]'
            : 'border-sky-400/25 bg-gradient-to-br from-sky-950/25 via-[#09101d] to-[#06090f] shadow-[0_12px_28px_-18px_rgba(14,165,233,0.38)]'
      }`}
      suppressHydrationWarning
    >
      {/* Ambient Animated HUD Aura */}
      <span
        aria-hidden="true"
        className={`ax-countdown-aura pointer-events-none absolute -top-10 -right-10 h-28 w-28 rounded-full blur-2xl ${
          isStarted ? 'bg-emerald-500/20' : isHot ? 'bg-[#ff4d6d]/18' : 'bg-sky-500/18'
        }`}
      />

      <div className="relative z-10 flex items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex items-center gap-1 sm:gap-1.5">
          {isStarted ? (
            <>
              <LivePulseBeacon color="bg-emerald-400" />
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-emerald-200 sm:px-2 sm:text-[10px]">
                STARTED / LIVE
              </span>
            </>
          ) : (
            <>
              <span
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border sm:h-5 sm:w-5 ${
                  isHot
                    ? 'border-[#ff4d6d]/40 bg-[#ff4d6d]/14 text-[#ff8fa3]'
                    : 'border-sky-400/40 bg-sky-500/15 text-sky-300'
                }`}
              >
                <Timer className={`h-2.5 w-2.5 sm:h-3 sm:w-3 ${isUrgent ? 'motion-safe:animate-pulse' : ''}`} />
              </span>
              <span
                className={`text-[9px] font-extrabold uppercase tracking-wider sm:text-[10px] ${
                  isHot ? 'text-[#ff8fa3]' : 'text-sky-300'
                }`}
              >
                {label || 'Starts In'}
              </span>
            </>
          )}
        </div>
        <span
          className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold sm:px-2 sm:text-[11px] ${
            isStarted
              ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
              : isHot
                ? 'border-[#ff4d6d]/30 bg-[#ff4d6d]/12 text-[#ffd6de]'
                : 'border-sky-400/25 bg-sky-500/10 text-sky-200'
          }`}
          suppressHydrationWarning
        >
          {humanRemaining}
        </span>
      </div>

      <div className="relative z-10">
        <CountdownDigitPair hoursStr={pad(hours)} minutesStr={pad(minutes)} tone={tone} size="card" />
      </div>

      <div className="relative z-10">
        <CountdownEnergyBar remainingPct={remainingPct} tone={tone} humanRemaining={humanRemaining} />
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
  if (diff === 0) {
    return null;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const tone = resolveCountdownTone(diff === 0, isUrgent, isCritical);

  return (
    <div
      className={`ax-ff-countdown-segment relative inline-flex w-full min-w-[230px] flex-col gap-2.5 overflow-hidden rounded-xl px-4 py-3 sm:w-auto ${
        diff === 0
          ? 'border-emerald-400/40 bg-gradient-to-br from-emerald-950/35 to-[#080e18]'
          : isCritical
            ? 'border-[#ff4d6d]/35 bg-[linear-gradient(135deg,rgba(255,77,109,0.11)_0%,rgba(11,14,24,0.96)_54%,rgba(7,9,15,0.98)_100%)] shadow-[0_14px_30px_-18px_rgba(255,77,109,0.58)]'
            : 'border-sky-400/30 bg-gradient-to-br from-sky-950/25 to-[#0a0e17]'
      }`}
      suppressHydrationWarning
    >
      <div
        className={`flex items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-widest ${
          diff === 0 ? 'text-emerald-300' : isCritical ? 'text-[#ff8fa3]' : 'text-sky-300'
        }`}
      >
        <span className="flex items-center gap-1.5">
          {diff === 0 ? (
            <LivePulseBeacon color="bg-emerald-400" />
          ) : (
            <Timer className={`h-3.5 w-3.5 ${isUrgent ? 'motion-safe:animate-pulse' : ''}`} />
          )}
          <span>{diff === 0 ? 'LIVE ARENA' : label}</span>
        </span>
        <span className="font-mono text-[11px] font-bold normal-case">{humanRemaining}</span>
      </div>

      <CountdownDigitPair hoursStr={pad(hours)} minutesStr={pad(minutes)} tone={tone} size="hero" />

      {diff === 0 ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-mono text-[11px] font-extrabold tracking-wider text-emerald-200">
            <LivePulseBeacon color="bg-emerald-400" />
            <span>TOURNAMENT STARTED</span>
          </div>
          <CountdownEnergyBar remainingPct={remainingPct} tone={tone} humanRemaining={humanRemaining} />
        </div>
      ) : (
        <CountdownEnergyBar remainingPct={remainingPct} tone={tone} humanRemaining={humanRemaining} />
      )}
    </div>
  );
}
