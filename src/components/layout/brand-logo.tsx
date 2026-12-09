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
      className="group flex items-center gap-2.5 select-none"
    >
      {/* Unique Tactical Shield + Crossed Blades + Ember Core Crest */}
      <div className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/50 bg-gradient-to-br from-[#1b141a] via-[#100d18] to-[#08090f] shadow-[0_0_20px_-4px_rgba(255,122,0,0.55)] transition group-hover:border-amber-300 group-hover:shadow-[0_0_26px_-2px_rgba(255,184,0,0.75)]">
        <svg viewBox="0 0 40 40" className="h-7 w-7" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="swShieldGrad" x1="6" y1="4" x2="34" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF2B2" />
              <stop offset="45%" stopColor="#FFB800" />
              <stop offset="80%" stopColor="#FF6B00" />
              <stop offset="100%" stopColor="#FF2E4C" />
            </linearGradient>
          </defs>
          {/* Crossed tactical blades behind shield */}
          <path d="M8 31L32 7M32 31L8 7" stroke="#FF7A00" strokeOpacity="0.55" strokeWidth="2.2" strokeLinecap="round" />
          {/* Hex/Shield armor frame */}
          <path
            d="M20 4L33 9.5V20.5C33 27.6 27.4 33.4 20 36C12.6 33.4 7 27.6 7 20.5V9.5L20 4Z"
            fill="#0D0F18"
            stroke="url(#swShieldGrad)"
            strokeWidth="2.4"
          />
          {/* Inner ember flame / Booyah crown mark */}
          <path
            d="M20 10L24.5 16.5L22.2 16.5L25.5 23.5L20 29L14.5 23.5L17.8 16.5L15.5 16.5L20 10Z"
            fill="url(#swShieldGrad)"
          />
          <circle cx="20" cy="21" r="2.1" fill="#0D0F18" />
        </svg>
        <span className="pointer-events-none absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#FFB800]" />
      </div>

      {/* Stacked Esports Wordmark */}
      <div className="leading-none">
        <div className="flex items-center gap-1.5">
          <span className="font-display text-xl font-black uppercase tracking-wider text-white">
            SQUAD
          </span>
          <span className="ax-booyah-text font-display text-xl font-black uppercase tracking-wider">
            WAR
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5">
          <span className="h-[2px] w-3 rounded-full bg-gradient-to-r from-amber-400 to-rose-500" />
          <span className="font-mono text-[9px] font-bold uppercase tracking-[0.22em] text-amber-300/90">
            FF TOURNAMENT ARENA
          </span>
        </div>
      </div>
    </motion.div>
  );
}
