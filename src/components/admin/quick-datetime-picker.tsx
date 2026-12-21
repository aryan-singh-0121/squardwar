'use client';

/**
 * File: src/components/admin/quick-datetime-picker.tsx
 * Kya Kam Hai (Job): Admin Console component (quick-datetime-picker) managing tournament/match/player/finance operations.
 * Controls Features: Match countdown HUD & IST start-time scheduler.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: DateTimePreset, formatLocalInput, formatLocalInputFromIso, buildClockPreset, QuickDateTimePicker.
 * Dependencies: react, lucide-react, @/components/ui/label, @/components/animations/tournament-hud.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { Calendar, Clock } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { computeHourMinuteCountdown } from '@/components/animations/tournament-hud';

export interface DateTimePreset {
  label: string;
  getValue: () => string;
}

export function formatLocalInput(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Parses an ISO timestamp (including UTC `Z`) into a local `YYYY-MM-DDTHH:mm` picker value
 * so creating or editing matches preserves the exact local clock time instead of slicing UTC.
 */
export function formatLocalInputFromIso(
  iso: string | null | undefined,
  fallbackMs = Date.now()
): string {
  const parsed = iso ? Date.parse(iso) : NaN;
  return formatLocalInput(Number.isFinite(parsed) ? parsed : fallbackMs);
}

export function buildClockPreset(daysAhead: number, hour24: number, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour24, minute, 0, 0);
  return formatLocalInput(d.getTime());
}

function parseParts(value: string) {
  const parsed = value ? new Date(value) : new Date();
  const safe = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const pad = (n: number) => String(n).padStart(2, '0');
  const dateStr = `${safe.getFullYear()}-${pad(safe.getMonth() + 1)}-${pad(safe.getDate())}`;
  const h24 = safe.getHours();
  const min = safe.getMinutes();
  const period: 'AM' | 'PM' = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return { dateStr, h12, min, period };
}

function combineParts(dateStr: string, h12: number, min: number, period: 'AM' | 'PM'): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return formatLocalInput(Date.now());
  let h24 = h12 % 12;
  if (period === 'PM') h24 += 12;
  const dt = new Date(y, m - 1, d, h24, min, 0, 0);
  return formatLocalInput(dt.getTime());
}

export function QuickDateTimePicker({
  label,
  value,
  onChange,
  presets = [
    { label: '+15m', getValue: () => formatLocalInput(Date.now() + 15 * 60_000) },
    { label: '+30m', getValue: () => formatLocalInput(Date.now() + 30 * 60_000) },
    { label: '+1h', getValue: () => formatLocalInput(Date.now() + 60 * 60_000) },
    { label: '+2h', getValue: () => formatLocalInput(Date.now() + 2 * 3_600_000) },
    { label: 'Today 8 PM', getValue: () => buildClockPreset(0, 20, 0) },
    { label: 'Today 9 PM', getValue: () => buildClockPreset(0, 21, 0) },
  ],
  accent = 'amber',
  helperText,
}: {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  presets?: DateTimePreset[];
  accent?: 'amber' | 'cyan' | 'violet';
  helperText?: string;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 10_000);
    return () => clearInterval(id);
  }, []);

  const parts = parseParts(value);
  const borderCls =
    accent === 'cyan'
      ? 'border-cyan-400/30'
      : accent === 'violet'
        ? 'border-violet-400/30'
        : 'border-amber-400/30';
  const labelCls =
    accent === 'cyan'
      ? 'text-cyan-200'
      : accent === 'violet'
        ? 'text-violet-200'
        : 'text-amber-200';
  const pillCls =
    accent === 'cyan'
      ? 'border-cyan-400/35 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
      : accent === 'violet'
        ? 'border-violet-400/35 bg-violet-500/15 text-violet-200 hover:bg-violet-500/25'
        : 'border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25';

  const pad = (n: number) => String(n).padStart(2, '0');
  const todayStr = (() => {
    const d = new Date(nowMs);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();
  const tomorrowStr = (() => {
    const d = new Date(nowMs);
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();

  const dayPrefix =
    parts.dateStr === todayStr
      ? 'Today'
      : parts.dateStr === tomorrowStr
        ? 'Tomorrow'
        : new Date(value).toLocaleDateString([], { day: '2-digit', month: 'short' });
  const clock12 = `${pad(parts.h12)}:${pad(parts.min)} ${parts.period}`;
  const friendlyTime = `${dayPrefix}, ${clock12}`;

  const countdownPreview = computeHourMinuteCountdown(value, nowMs);
  const isPastTarget = countdownPreview.diff === 0;
  const userTimerText = isPastTarget
    ? 'Past / Starts Immediately (00 HR : 00 MIN)'
    : `Users see: ${pad(countdownPreview.hours)} HR : ${pad(countdownPreview.minutes)} MIN left (${countdownPreview.humanRemaining})`;

  const minuteOptions = Array.from({ length: 60 }, (_, idx) => idx);
  const quickMinutes = [0, 10, 15, 20, 30, 45];

  return (
    <div className={`space-y-3 rounded-xl border ${borderCls} bg-slate-950/85 p-3.5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${labelCls}`}>
          <Clock className="h-3.5 w-3.5" />
          <span>{label}</span>
        </Label>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded border border-cyan-400/35 bg-cyan-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-200">
            Starts: {friendlyTime}
          </span>
          <span
            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold ${
              isPastTarget
                ? 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {userTimerText}
          </span>
        </div>
      </div>

      {/* Row 1: One-Tap Offset & Popular Slot Shortcuts */}
      <div className="flex flex-wrap items-center gap-1.5">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onChange(p.getValue())}
            className={`cursor-pointer rounded-md border px-2.5 py-1 font-mono text-[11px] font-bold transition ${pillCls}`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Row 2: Exact Clock Selector — Day (Today / Tomorrow / Date) + Hour (1-12) + Minute (00-59) + AM/PM */}
      <div className="grid grid-cols-12 items-center gap-2">
        <div className="col-span-12 flex flex-wrap items-center gap-1.5 sm:col-span-5">
          <button
            type="button"
            onClick={() => onChange(combineParts(todayStr, parts.h12, parts.min, parts.period))}
            className={`h-9 cursor-pointer rounded-lg border px-2.5 text-xs font-bold transition ${
              parts.dateStr === todayStr
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => onChange(combineParts(tomorrowStr, parts.h12, parts.min, parts.period))}
            className={`h-9 cursor-pointer rounded-lg border px-2.5 text-xs font-bold transition ${
              parts.dateStr === tomorrowStr
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
            }`}
          >
            Tomorrow
          </button>
          <div className="relative min-w-[125px] flex-1">
            <Calendar className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="date"
              aria-label={`${label} Date`}
              value={parts.dateStr}
              onChange={(e) => {
                if (e.target.value) {
                  onChange(combineParts(e.target.value, parts.h12, parts.min, parts.period));
                }
              }}
              className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900 pl-8 pr-2 font-mono text-xs text-white [color-scheme:dark]"
            />
          </div>
        </div>

        <div className="col-span-4 sm:col-span-2">
          <select
            aria-label={`${label} Hour`}
            value={String(parts.h12)}
            onChange={(e) => {
              const raw = Math.min(12, Math.max(1, Number(e.target.value) || 12));
              onChange(combineParts(parts.dateStr, raw, parts.min, parts.period));
            }}
            className="h-9 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2 font-mono text-xs font-bold text-white"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((hr) => (
              <option key={hr} value={String(hr)}>
                {hr} HR
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-4 sm:col-span-3">
          <select
            aria-label={`${label} Minute`}
            value={String(parts.min)}
            onChange={(e) => {
              const raw = Math.min(59, Math.max(0, Number(e.target.value) || 0));
              onChange(combineParts(parts.dateStr, parts.h12, raw, parts.period));
            }}
            className="h-9 w-full cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2 font-mono text-xs font-bold text-white"
          >
            {minuteOptions.map((m) => (
              <option key={m} value={String(m)}>
                {pad(m)} MIN
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-4 sm:col-span-2 grid grid-cols-2 overflow-hidden rounded-lg border border-slate-700 bg-slate-900">
          {(['AM', 'PM'] as const).map((mer) => (
            <button
              key={mer}
              type="button"
              onClick={() => onChange(combineParts(parts.dateStr, parts.h12, parts.min, mer))}
              className={`h-9 cursor-pointer font-mono text-xs font-bold transition ${
                parts.period === mer
                  ? 'bg-amber-400 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {mer}
            </button>
          ))}
        </div>
      </div>

      {/* Row 3: Quick Exact Minute Taps (:00, :10, :15, :20, :30, :45) */}
      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
        <span className="font-semibold text-slate-400">Quick Min:</span>
        {quickMinutes.map((qm) => (
          <button
            key={qm}
            type="button"
            onClick={() => onChange(combineParts(parts.dateStr, parts.h12, qm, parts.period))}
            className={`cursor-pointer rounded border px-2 py-0.5 font-mono font-bold transition ${
              parts.min === qm
                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                : 'border-slate-700 bg-slate-900/80 text-slate-300 hover:border-slate-500 hover:text-white'
            }`}
          >
            :{pad(qm)}
          </button>
        ))}
      </div>

      {helperText && <p className="text-[11px] text-slate-400">{helperText}</p>}
    </div>
  );
}
