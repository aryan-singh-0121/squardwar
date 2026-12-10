'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ChevronDown, Radio, Timer } from 'lucide-react';
import { LivePulseBeacon } from './motion-primitives';

export function TournamentCountdown({
  targetIso,
  label,
  initialNowMs,
}: {
  targetIso: string;
  label?: string;
  initialNowMs?: number;
}) {
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());

  useEffect(() => {
    const init = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearTimeout(init);
      clearInterval(interval);
    };
  }, []);

  const targetMs = Date.parse(targetIso);
  const diff = Number.isFinite(targetMs) ? Math.max(0, targetMs - nowMs) : 0;
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1000);

  const pad = (n: number) => String(n).padStart(2, '0');
  const segments = [
    { val: pad(days), unit: 'D' },
    { val: pad(hours), unit: 'H' },
    { val: pad(minutes), unit: 'M' },
    { val: pad(seconds), unit: 'S' },
  ];

  return (
    <div
      className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-[#050914]/92 px-2.5 py-1.5 text-xs shadow-[0_0_20px_-8px_rgba(34,211,238,0.4)]"
      suppressHydrationWarning
    >
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
        <Timer className="h-3.5 w-3.5" />
      </span>
      {label && <span className="mr-0.5 text-[11px] font-medium text-slate-400">{label}</span>}
      {diff === 0 ? (
        <span className="rounded-md border border-rose-500/35 bg-rose-500/15 px-2 py-0.5 font-mono text-[11px] font-extrabold tracking-wider text-rose-300">
          CLOSED
        </span>
      ) : (
        <div className="flex items-center gap-1" suppressHydrationWarning>
          {segments.map((seg, idx) => (
            <span
              key={seg.unit}
              className={`inline-flex items-baseline gap-0.5 rounded-md border px-1.5 py-0.5 font-mono tabular-nums ${
                idx === 3
                  ? 'border-amber-400/30 bg-amber-500/10 text-amber-200'
                  : 'border-white/10 bg-white/[0.04] text-cyan-100'
              }`}
              suppressHydrationWarning
            >
              <span className="text-xs font-extrabold leading-none" suppressHydrationWarning>{seg.val}</span>
              <span className="text-[9px] font-bold uppercase text-slate-400">{seg.unit}</span>
            </span>
          ))}
        </div>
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
  const reduced = useReducedMotion();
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
            <AnimatePresence mode="wait">
              <motion.p
                key={index}
                initial={reduced ? undefined : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: 0.35 }}
                className="truncate text-xs font-semibold tracking-wide text-slate-200 sm:text-sm"
              >
                {items[index]}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>

        <div className="hidden items-center gap-1.5 text-xs font-mono text-cyan-300 sm:flex">
          <Radio className="h-3.5 w-3.5" />
          <span>24/7 CUSTOM LOBBIES</span>
        </div>
      </div>
    </div>
  );
}

export function FaqAccordion({
  faqs,
}: {
  faqs: Array<{ question: string; answer: string }>;
}) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const reduced = useReducedMotion();

  return (
    <div className="space-y-3">
      {faqs.map((faq, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div
            key={idx}
            className={`overflow-hidden rounded-xl border transition-colors ${
              isOpen
                ? 'border-cyan-400/40 bg-slate-900/90'
                : 'border-slate-800/90 bg-slate-950/70 hover:border-slate-700'
            }`}
          >
            <button
              type="button"
              onClick={() => setOpenIdx(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer"
            >
              <span className="text-base font-semibold text-white sm:text-lg">{faq.question}</span>
              <ChevronDown
                className={`h-5 w-5 shrink-0 text-cyan-400 transition-transform duration-200 ${
                  isOpen ? 'rotate-180' : ''
                }`}
              />
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  initial={reduced ? undefined : { height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={reduced ? undefined : { height: 0, opacity: 0 }}
                  transition={{ duration: 0.24 }}
                >
                  <p className="border-t border-slate-800/80 px-5 py-4 text-sm leading-relaxed text-slate-300 sm:text-base">
                    {faq.answer}
                  </p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

export function AnimatedTelemetryNumber({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (reduced || value === 0) {
      return;
    }
    let frame = 0;
    const totalFrames = 20;
    const timer = setInterval(() => {
      frame += 1;
      const progress = Math.min(1, frame / totalFrames);
      setDisplay(Math.round(value * (1 - Math.pow(1 - progress, 3))));
      if (frame >= totalFrames) clearInterval(timer);
    }, 22);
    return () => clearInterval(timer);
  }, [value, reduced]);

  return <span className="tabular-nums">{reduced ? value : display}</span>;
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
  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());

  useEffect(() => {
    const init = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearTimeout(init);
      clearInterval(interval);
    };
  }, []);

  const targetMs = Date.parse(targetIso);
  const diff = Number.isFinite(targetMs) ? Math.max(0, targetMs - nowMs) : 0;
  const totalHours = Math.floor(diff / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');

  return (
    <div className="ax-ff-countdown-segment inline-flex flex-col items-center rounded-xl px-4 py-2.5" suppressHydrationWarning>
      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
        <Timer className="h-3.5 w-3.5" />
        <span>{label}</span>
      </div>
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
          <span className="text-xl font-black leading-none text-amber-300 sm:text-2xl" suppressHydrationWarning>{pad(seconds)}</span>
          <span className="mt-1 text-[9px] font-bold tracking-widest text-slate-400">SECONDS</span>
        </div>
      </div>
    </div>
  );
}
