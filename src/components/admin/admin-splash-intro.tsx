'use client';

/**
 * File: src/components/admin/admin-splash-intro.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: AdminSplashIntro.
 * Imports: react, lucide-react.
 * Client Component ('use client') | Hooks: useState, useEffect.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useEffect, useState } from 'react';
import { Code2, ShieldCheck, Terminal, X } from 'lucide-react';

const STORAGE_KEY = 'sqw_admin_splash_seen';

export function AdminSplashIntro() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (sessionStorage.getItem(STORAGE_KEY) === '1') return;
      sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage access errors
    }

    const showTimer = setTimeout(() => setVisible(true), 0);
    const hideTimer = setTimeout(() => setVisible(false), 1800);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setVisible(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-label="Squad War Admin Command Center Intro"
      className="pointer-events-none fixed inset-x-0 top-16 z-50 flex justify-center px-4 sm:justify-end sm:top-20 sm:right-6 sm:inset-x-auto"
    >
      <div className="pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-2xl border border-amber-400/35 bg-[#080D1B]/95 p-4 shadow-2xl backdrop-blur-md transition-all duration-300">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/45 bg-[#121829]">
              <span
                aria-hidden="true"
                className="absolute inset-0.5 rounded-lg border border-dashed border-amber-400/40 animate-[spin_10s_linear_infinite]"
              />
              <svg viewBox="0 0 64 64" className="relative h-7 w-7" fill="none" xmlns="http://www.w3.org/2000/svg">
                <polygon points="32,7 54,19 48,47 32,57 16,47 10,19" fill="#0D111D" stroke="#FFB800" strokeOpacity="0.45" strokeWidth="1.6" />
                <polygon points="8,16 26,22 26,28 12,23" fill="#FF9500" />
                <polygon points="56,16 38,22 38,28 52,23" fill="#FF9500" />
                <polygon points="32,14 41,28 36,30 39,45 32,56 25,45 28,30 23,28" fill="#FFB800" />
                <circle cx="32" cy="31.5" r="2.2" fill="#FFF3B0" />
              </svg>
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                <Terminal className="h-3 w-3" />
                <span>Command Center Online</span>
              </div>
              <p className="mt-0.5 font-display text-sm font-black uppercase tracking-wide text-white">
                SQUAD <span className="ax-booyah-text">WAR</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setVisible(false)}
            aria-label="Close architect notice"
            className="cursor-pointer rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-slate-950/80 px-3 py-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
            <Code2 className="h-3.5 w-3.5 text-cyan-300" />
            <span>Built by</span>
            <span className="font-display font-black tracking-wider text-white">ARYAN SINGH</span>
          </div>
          <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-300">
            <ShieldCheck className="h-3 w-3" /> RLS
          </span>
        </div>
      </div>
    </div>
  );
}
