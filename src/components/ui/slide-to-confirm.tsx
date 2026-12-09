'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useTransform } from 'framer-motion';
import { ChevronsRight, CheckCircle2, Lock, Volume2 } from 'lucide-react';
import { playEsportsConfirmSound, playSlideTickSound } from '@/lib/utilities/sound-fx';

export function SlideToConfirmButton({
  label = 'Slide to Confirm Payment',
  confirmedLabel = 'Confirmed! Processing...',
  disabled = false,
  disabledReason = 'Enter UTR number above to unlock slider',
  busy = false,
  onConfirm,
}: {
  label?: string;
  confirmedLabel?: string;
  disabled?: boolean;
  disabledReason?: string;
  busy?: boolean;
  onConfirm: () => Promise<boolean> | boolean | void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const lastTickRef = useRef(0);
  const [slideLimit, setSlideLimit] = useState(220);
  const [confirmed, setConfirmed] = useState(false);
  const x = useMotionValue(0);

  useEffect(() => {
    const updateWidth = () => {
      if (!trackRef.current) return;
      setSlideLimit(Math.max(120, trackRef.current.clientWidth - 64));
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const progressWidth = useTransform(x, (val) => `${Math.max(56, val + 56)}px`);

  const triggerConfirm = async () => {
    if (disabled || busy || confirmed) return;
    setConfirmed(true);
    playEsportsConfirmSound();
    try {
      const ok = await onConfirm();
      if (ok === false) {
        setConfirmed(false);
        x.set(0);
      }
    } catch {
      setConfirmed(false);
      x.set(0);
    }
  };

  return (
    <div className="space-y-1.5">
      <div
        ref={trackRef}
        className={`relative flex h-14 w-full items-center overflow-hidden rounded-2xl border select-none ${
          disabled
            ? 'border-slate-800 bg-slate-950/75 opacity-60'
            : confirmed
              ? 'border-emerald-400 bg-emerald-950/50 shadow-[0_0_26px_rgba(16,185,129,0.4)]'
              : 'border-amber-400/60 bg-gradient-to-r from-[#12131f] to-[#1e1510] shadow-[0_8px_28px_-10px_rgba(255,122,0,0.55)]'
        }`}
      >
        {!disabled && (
          <motion.div
            style={{ width: confirmed ? '100%' : progressWidth }}
            className={`pointer-events-none absolute inset-y-0 left-0 ${
              confirmed
                ? 'bg-gradient-to-r from-emerald-500/40 to-emerald-400/50'
                : 'bg-gradient-to-r from-[#FF7A00]/35 to-[#FFB800]/55'
            }`}
          />
        )}

        <div className="pointer-events-none flex w-full items-center justify-center px-14 text-center">
          <span
            className={`flex items-center gap-1.5 font-display text-sm font-black uppercase tracking-wider sm:text-base ${
              confirmed ? 'text-emerald-200' : disabled ? 'text-slate-500' : 'text-amber-200'
            }`}
          >
            {disabled ? (
              <>
                <Lock className="h-4 w-4" />
                <span className="truncate">{disabledReason}</span>
              </>
            ) : confirmed || busy ? (
              <>
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                <span>{confirmedLabel}</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                <span>{label}</span>
              </>
            )}
          </span>
        </div>

        {!disabled && !confirmed && (
          <motion.button
            type="button"
            aria-label={label}
            drag="x"
            dragConstraints={{ left: 0, right: slideLimit }}
            dragElastic={0.04}
            dragMomentum={false}
            style={{ x }}
            onDrag={(_, info) => {
              const ratio = Math.min(1, Math.max(0, info.offset.x / slideLimit));
              if (Math.abs(ratio - lastTickRef.current) > 0.14) {
                lastTickRef.current = ratio;
                playSlideTickSound(ratio);
              }
            }}
            onDragEnd={(_, info) => {
              if (info.offset.x >= slideLimit * 0.72) {
                x.set(slideLimit);
                void triggerConfirm();
              } else {
                x.set(0);
              }
            }}
            whileTap={{ scale: 0.96 }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                void triggerConfirm();
              }
            }}
            className="absolute left-1.5 z-10 flex h-11 w-12 cursor-grab items-center justify-center rounded-xl bg-gradient-to-br from-[#FFB800] to-[#FF6B00] text-slate-950 shadow-[0_0_18px_rgba(255,184,0,0.65)] active:cursor-grabbing"
          >
            <ChevronsRight className="h-6 w-6 stroke-[2.6]" />
          </motion.button>
        )}
      </div>
    </div>
  );
}
