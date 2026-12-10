'use client';

import { motion } from 'framer-motion';

export function SquadWarLogo({
  siteName = 'Squad War',
  customLogoUrl,
}: {
  siteName?: string;
  customLogoUrl?: string | null;
}) {
  const isDefaultSvg = !customLogoUrl || customLogoUrl === '/logo/arenax-logo.svg';

  if (!isDefaultSvg && customLogoUrl) {
    return (
      <div className="flex items-center gap-2.5">
        <img src={customLogoUrl} alt={siteName} className="h-9 w-auto rounded-lg object-contain" />
        <span className="ax-booyah-text font-display text-xl font-black uppercase tracking-wider">
          {siteName}
        </span>
      </div>
    );
  }

  return (
    <motion.div
      whileHover={{ scale: 1.03 }}
      transition={{ type: 'spring', stiffness: 320, damping: 20 }}
      className="group flex shrink-0 items-center gap-2 sm:gap-2.5 select-none"
    >
      {/* Crisp Dual-Blade Tactical Crest + Booyah Crown */}
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/55 bg-gradient-to-br from-[#1f1422] via-[#100d18] to-[#07090f] shadow-[0_0_22px_-4px_rgba(255,140,0,0.65)] transition group-hover:border-amber-300 group-hover:shadow-[0_0_28px_-2px_rgba(255,184,0,0.85)] sm:h-10 sm:w-10">
        <svg viewBox="0 0 48 48" className="h-7 w-7 sm:h-8 sm:w-8" fill="none" xmlns="http://www.w3.org/2000/svg" shapeRendering="geometricPrecision">
          <defs>
            <linearGradient id="swShieldStroke" x1="8" y1="6" x2="40" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF5C0" />
              <stop offset="45%" stopColor="#FFB800" />
              <stop offset="85%" stopColor="#FF6B00" />
              <stop offset="100%" stopColor="#FF2E4C" />
            </linearGradient>
            <linearGradient id="swCoreGem" x1="24" y1="12" x2="24" y2="35" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFE58F" />
              <stop offset="55%" stopColor="#FF9500" />
              <stop offset="100%" stopColor="#FF3B30" />
            </linearGradient>
          </defs>
          {/* Crisp crossed diagonal blades */}
          <path d="M10 38L38 10M38 38L10 10" stroke="#FF8A1E" strokeOpacity="0.45" strokeWidth="2.4" strokeLinecap="round" />
          {/* Precision hexagonal tactical shield */}
          <path
            d="M24 5L39 11.2V24.2C39 32.8 32.5 39.8 24 43C15.5 39.8 9 32.8 9 24.2V11.2L24 5Z"
            fill="#0A0D16"
            stroke="url(#swShieldStroke)"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          {/* Inner wing accents */}
          <path
            d="M15 16L24 11.5L33 16"
            stroke="#FFE58F"
            strokeOpacity="0.6"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Razor-sharp central spear / Booyah emblem */}
          <path
            d="M24 13L30.5 21.5L26.8 21.5L29.5 29.5L24 35.5L18.5 29.5L21.2 21.5L17.5 21.5L24 13Z"
            fill="url(#swCoreGem)"
          />
          {/* Tactical crosshair diamond core */}
          <path d="M24 21.5L26.5 24L24 26.5L21.5 24L24 21.5Z" fill="#0A0D16" />
        </svg>
        <span className="pointer-events-none absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#FFB800]" />
      </div>

      {/* Stacked Esports Wordmark */}
      <div className="shrink-0 leading-none">
        <div className="flex items-center gap-1 whitespace-nowrap sm:gap-1.5">
          <span className="font-display text-lg font-black uppercase tracking-wider text-white sm:text-xl">
            SQUAD
          </span>
          <span className="ax-booyah-text font-display text-lg font-black uppercase tracking-wider sm:text-xl">
            WAR
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1 whitespace-nowrap sm:gap-1.5">
          <span className="h-[2px] w-2.5 shrink-0 rounded-full bg-gradient-to-r from-amber-400 to-rose-500 sm:w-3" />
          <span className="font-mono text-[8px] font-bold uppercase tracking-[0.14em] text-amber-300/90 sm:text-[9px] sm:tracking-[0.2em]">
            FF TOURNAMENT ARENA
          </span>
        </div>
      </div>
    </motion.div>
  );
}
