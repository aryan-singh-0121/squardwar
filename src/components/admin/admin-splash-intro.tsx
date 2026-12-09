'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ShieldCheck, Sparkles, Terminal } from 'lucide-react';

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
    const hideTimer = setTimeout(() => setVisible(false), 2100);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
    };
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35 }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#04060e]/95 px-4 backdrop-blur-2xl"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -10 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-md overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-br from-[#0e1326] via-[#090c18] to-[#130d1e] p-8 text-center shadow-[0_0_80px_-10px_rgba(245,158,11,0.45)]"
          >
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ duration: 8, repeat: Infinity, ease: 'linear' }}
              className="mx-auto mb-5 flex h-20 w-20 items-center justify-center rounded-2xl border border-amber-400/50 bg-amber-500/10 shadow-[0_0_32px_rgba(251,191,36,0.35)]"
            >
              <ShieldCheck className="h-10 w-10 text-amber-300" />
            </motion.div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300">
              <Terminal className="h-3 w-3" />
              <span>Admin Operations Console</span>
            </div>

            <h2 className="mt-4 font-display text-2xl font-black uppercase tracking-wider text-white sm:text-3xl">
              SQUAD <span className="ax-booyah-text">WAR</span>
            </h2>

            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.28, duration: 0.4 }}
              className="mt-4 rounded-2xl border border-amber-400/30 bg-black/40 px-4 py-3"
            >
              <p className="flex items-center justify-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.22em] text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Built &amp; Developed By</span>
              </p>
              <p className="ax-booyah-text mt-1 font-display text-xl font-black tracking-wide text-white">
                ARYAN SINGH
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Developer &amp; Platform Architect
              </p>
            </motion.div>

            <div className="mt-5 h-1 w-full overflow-hidden rounded-full bg-white/10">
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: 1.85, ease: 'easeInOut' }}
                className="h-full bg-gradient-to-r from-amber-400 via-orange-500 to-cyan-400"
              />
            </div>

            <button
              type="button"
              onClick={() => setVisible(false)}
              className="mt-4 cursor-pointer text-[11px] font-medium text-slate-400 hover:text-white"
            >
              Enter Console →
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
