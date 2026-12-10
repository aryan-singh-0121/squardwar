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
      {/* Signature Squad War Crowned Hex Crest + Forged SW Emblem */}
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/60 bg-gradient-to-br from-[#231420] via-[#0E111E] to-[#060810] shadow-[0_0_24px_-4px_rgba(255,153,0,0.7)] transition group-hover:border-amber-300 group-hover:shadow-[0_0_32px_-2px_rgba(255,184,0,0.9)] sm:h-10 sm:w-10">
        <svg viewBox="0 0 64 64" className="h-7 w-7 sm:h-8 sm:w-8" fill="none" xmlns="http://www.w3.org/2000/svg" shapeRendering="geometricPrecision">
          <defs>
            <linearGradient id="swCrownGold" x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF6C4" />
              <stop offset="40%" stopColor="#FFC107" />
              <stop offset="78%" stopColor="#FF6B00" />
              <stop offset="100%" stopColor="#FF244C" />
            </linearGradient>
            <linearGradient id="swInnerHex" x1="32" y1="10" x2="32" y2="56" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1A1328" />
              <stop offset="100%" stopColor="#070A14" />
            </linearGradient>
          </defs>

          {/* Crown Apex Triad */}
          <path
            d="M21 15L26 9L32 14L38 9L43 15"
            stroke="url(#swCrownGold)"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Armored Hex-Shield Frame */}
          <path
            d="M32 14L52 21.5V37.2C52 46.5 43.2 53.8 32 58C20.8 53.8 12 46.5 12 37.2V21.5L32 14Z"
            fill="url(#swInnerHex)"
            stroke="url(#swCrownGold)"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />

          {/* Stylized Forged "S" Monogram Left Wing */}
          <path
            d="M29 25.5H21.8C19.9 25.5 18.8 26.8 18.8 28.4C18.8 30.1 20 31.1 21.8 31.4L26.2 32.1C28 32.4 29 33.4 29 35.1C29 37 27.6 38.2 25.5 38.2H18.8"
            stroke="url(#swCrownGold)"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Stylized Razor "W" Right Wing */}
          <path
            d="M32.5 25.5L35.4 38.2L39.1 30L42.8 38.2L45.8 25.5"
            stroke="#FFFFFF"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Tactical Bottom Flame Accent */}
          <path
            d="M24 46.5L32 43.5L40 46.5L32 51.5L24 46.5Z"
            fill="url(#swCrownGold)"
          />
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
