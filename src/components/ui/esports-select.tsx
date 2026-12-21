'use client';

/**
 * File: src/components/ui/esports-select.tsx
 * Kya Kam Hai (Job): Shared interactive React UI primitive (esports-select) used across Squad War screens.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: EsportsSelectOption, EsportsSelect.
 * Dependencies: react, lucide-react.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface EsportsSelectOption {
  value: string;
  label: string;
  hint?: string;
  icon?: ReactNode;
}

export function EsportsSelect({
  ariaLabel,
  value,
  onChange,
  options,
  leadingIcon,
  accentClass = 'border-sky-400/30 hover:border-sky-400/70 hover:bg-sky-500/10',
  compact = false,
}: {
  ariaLabel: string;
  value: string;
  onChange: (nextValue: string) => void;
  options: EsportsSelectOption[];
  leadingIcon?: ReactNode;
  accentClass?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const current = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full cursor-pointer items-center justify-between border bg-slate-950/90 text-left font-semibold text-white transition ${
          compact ? 'h-8 gap-1.5 rounded-lg px-2.5 text-[11px]' : 'h-10 gap-2 rounded-xl px-3 text-xs'
        } ${accentClass}`}
      >
        <span className={`flex min-w-0 items-center ${compact ? 'gap-1.5' : 'gap-2'}`}>
          <span className="shrink-0">{current?.icon ?? leadingIcon}</span>
          <span className="truncate">{current?.label ?? value}</span>
        </span>
        <ChevronDown
          className={`shrink-0 text-slate-400 transition-transform duration-200 ${compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} ${open ? 'rotate-180 text-sky-300' : ''}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={ariaLabel}
          className="absolute left-0 right-0 z-40 mt-1.5 min-w-[220px] overflow-hidden rounded-xl border border-sky-400/35 bg-[#090d1a]/95 p-1.5 shadow-[0_18px_45px_rgba(0,0,0,0.8)] backdrop-blur-xl"
        >
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                  selected
                    ? 'bg-gradient-to-r from-sky-500/20 to-blue-600/15 font-bold text-sky-200'
                    : 'text-slate-200 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                  <span className="min-w-0">
                    <span className="block truncate">{opt.label}</span>
                    {opt.hint && (
                      <span className="block truncate text-[10px] font-normal text-slate-400">
                        {opt.hint}
                      </span>
                    )}
                  </span>
                </span>
                {selected && <Check className="h-3.5 w-3.5 shrink-0 text-sky-300" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
