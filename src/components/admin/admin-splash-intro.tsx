'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { ArrowRight, Code2, ShieldCheck, Terminal } from 'lucide-react';
import { BorderBeam } from '@/components/ui/border-beam';

const STORAGE_KEY = 'sqw_admin_splash_seen';

export function AdminSplashIntro() {
  const [visible, setVisible] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (sessionStorage.getItem(STORAGE_KEY) === '1') return;
      sessionStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage access errors
    }

    const showTimer = setTimeout(() => setVisible(true), 0);
    const hideTimer = setTimeout(() => setVisible(false), reduced ? 1200 : 2600);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        setVisible(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [reduced]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="dialog"
          aria-label="Squad War Admin Command Center Intro"
          onClick={() => setVisible(false)}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#040711]/92 px-4 backdrop-blur-2xl"
        >
          {/* Ambient radial aura behind card */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute h-80 w-80 rounded-full bg-amber-500/15 blur-[100px]"
          />

          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.92, y: 18 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -12 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-md overflow-hidden rounded-3xl border border-amber-400/25 bg-gradient-to-b from-[#0C1224]/95 via-[#070B17]/98 to-[#0B0F1E]/95 p-7 text-center shadow-[0_32px_90px_-16px_rgba(0,0,0,0.9)] sm:p-8"
          >
            <BorderBeam
              size={180}
              duration={4}
              colorFrom="#fbbf24"
              colorTo="#22d3ee"
              borderWidth={1.5}
            />

            {/* Top HUD telemetry eyebrow */}
            <motion.div
              initial={reduced ? undefined : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08, duration: 0.35 }}
              className="mx-auto inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-200"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              <Terminal className="h-3 w-3 text-cyan-300" />
              <span>Command Center Online</span>
            </motion.div>

            {/* Dual Orbital HUD Rings + Steady Squad War Crest */}
            <div className="relative mx-auto mt-6 mb-5 flex h-24 w-24 items-center justify-center">
              {!reduced && (
                <>
                  <motion.div
                    aria-hidden="true"
                    animate={{ rotate: 360 }}
                    transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
                    className="absolute inset-0 rounded-full border border-dashed border-amber-400/45"
                  />
                  <motion.div
                    aria-hidden="true"
                    animate={{ rotate: -360 }}
                    transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
                    className="absolute inset-2 rounded-full border border-cyan-400/30 border-t-amber-300/80 border-r-transparent"
                  />
                </>
              )}
              <motion.div
                initial={reduced ? undefined : { scale: 0.72, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.12, type: 'spring', stiffness: 260, damping: 20 }}
                className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/45 bg-gradient-to-br from-[#191224] via-[#0B0E1A] to-[#060811] shadow-[0_0_36px_-6px_rgba(251,191,36,0.55)]"
              >
                <svg viewBox="0 0 64 64" className="h-11 w-11" fill="none" xmlns="http://www.w3.org/2000/svg" shapeRendering="geometricPrecision">
                  <defs>
                    <linearGradient id="swSplashFlame" x1="32" y1="6" x2="32" y2="57" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FFF5BA" />
                      <stop offset="38%" stopColor="#FFB800" />
                      <stop offset="75%" stopColor="#FF6B00" />
                      <stop offset="100%" stopColor="#FF244C" />
                    </linearGradient>
                    <linearGradient id="swSplashWingL" x1="8" y1="16" x2="26" y2="38" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FFF0A6" />
                      <stop offset="60%" stopColor="#FF9500" />
                      <stop offset="100%" stopColor="#E11D48" />
                    </linearGradient>
                    <linearGradient id="swSplashWingR" x1="56" y1="16" x2="38" y2="38" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#FFF0A6" />
                      <stop offset="60%" stopColor="#FF9500" />
                      <stop offset="100%" stopColor="#E11D48" />
                    </linearGradient>
                  </defs>
                  <polygon points="32,7 54,19 48,47 32,57 16,47 10,19" fill="#0D111D" fillOpacity="0.92" stroke="#FFB800" strokeOpacity="0.32" strokeWidth="1.4" />
                  <polygon points="8,16 26,22 26,28 12,23" fill="url(#swSplashWingL)" />
                  <polygon points="11,26 26,30 26,36 16,33" fill="url(#swSplashWingL)" fillOpacity="0.85" />
                  <polygon points="56,16 38,22 38,28 52,23" fill="url(#swSplashWingR)" />
                  <polygon points="53,26 38,30 38,36 48,33" fill="url(#swSplashWingR)" fillOpacity="0.85" />
                  <polygon points="32,6 37,15 32,13 27,15" fill="#FFF5BA" />
                  <polygon points="32,14 41,28 36,30 39,45 32,56 25,45 28,30 23,28" fill="url(#swSplashFlame)" />
                  <polygon points="32,25 36.5,31.5 32,38 27.5,31.5" fill="#090C16" />
                  <circle cx="32" cy="31.5" r="2.1" fill="#FFF3B0" />
                </svg>
              </motion.div>
            </div>

            <motion.h2
              initial={reduced ? undefined : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.18, duration: 0.38 }}
              className="font-display text-2xl font-black uppercase tracking-wider text-white sm:text-3xl"
            >
              SQUAD <span className="ax-booyah-text">WAR</span>
            </motion.h2>

            {/* Kinetic Architect Signature Panel */}
            <motion.div
              initial={reduced ? undefined : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="relative mt-5 overflow-hidden rounded-2xl border border-amber-400/30 bg-gradient-to-br from-[#0F1629]/90 via-[#090E1C]/95 to-[#141122]/90 px-4 py-4 shadow-inner"
            >
              {!reduced && (
                <motion.div
                  aria-hidden="true"
                  initial={{ x: '-120%' }}
                  animate={{ x: '220%' }}
                  transition={{ delay: 0.45, duration: 1.35, ease: 'easeInOut' }}
                  className="pointer-events-none absolute inset-y-0 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-amber-300/15 to-transparent"
                />
              )}
              <p className="flex items-center justify-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-300/90">
                <Code2 className="h-3.5 w-3.5 text-cyan-300" />
                <span>Built &amp; Engineered By</span>
              </p>
              <motion.p
                initial={reduced ? undefined : { letterSpacing: '0.24em', opacity: 0.4 }}
                animate={{ letterSpacing: '0.1em', opacity: 1 }}
                transition={{ delay: 0.38, duration: 0.55, ease: 'easeOut' }}
                className="ax-booyah-text mt-1.5 font-display text-2xl font-black uppercase text-white sm:text-[26px]"
              >
                ARYAN SINGH
              </motion.p>
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>Developer &amp; Platform Architect</span>
              </div>
            </motion.div>

            {/* Boot Progress & Telemetry */}
            <div className="mt-5 space-y-2">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <span>Vault Security &bull; RLS</span>
                <span className="text-amber-300">Ready</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <motion.div
                  initial={{ width: '0%' }}
                  animate={{ width: '100%' }}
                  transition={{ duration: reduced ? 1.0 : 2.35, ease: [0.22, 1, 0.36, 1] }}
                  className="h-full rounded-full bg-gradient-to-r from-amber-400 via-orange-500 to-cyan-400 shadow-[0_0_12px_rgba(251,191,36,0.6)]"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setVisible(false)}
              className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-amber-400/40 hover:bg-amber-500/10 hover:text-white"
            >
              <span>Enter Console</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
