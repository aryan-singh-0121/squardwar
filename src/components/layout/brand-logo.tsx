'use client';

/**
 * File: src/components/layout/brand-logo.tsx
 * Kya Kam Hai (Job): Global shell UI component (brand-logo) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: SquadWarLogo.
 * Dependencies: Node/Web standard APIs.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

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
    <div
      className="group flex shrink-0 items-center gap-2 transition-transform duration-200 hover:scale-[1.03] sm:gap-2.5 select-none"
    >
      {/* Pro Esports Winged Flame Crest */}
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/55 bg-gradient-to-br from-[#1d1227] via-[#0c0f1c] to-[#060811] shadow-[0_0_24px_-4px_rgba(255,140,0,0.65)] transition group-hover:border-amber-300 group-hover:shadow-[0_0_32px_-2px_rgba(255,184,0,0.9)] sm:h-10 sm:w-10">
        <svg viewBox="0 0 64 64" className="h-7 w-7 sm:h-8 sm:w-8" fill="none" xmlns="http://www.w3.org/2000/svg" shapeRendering="geometricPrecision">
          <defs>
            <linearGradient id="swProFlame" x1="32" y1="6" x2="32" y2="57" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF5BA" />
              <stop offset="38%" stopColor="#FFB800" />
              <stop offset="75%" stopColor="#FF6B00" />
              <stop offset="100%" stopColor="#FF244C" />
            </linearGradient>
            <linearGradient id="swProWingL" x1="8" y1="16" x2="26" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF0A6" />
              <stop offset="60%" stopColor="#FF9500" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
            <linearGradient id="swProWingR" x1="56" y1="16" x2="38" y2="38" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFF0A6" />
              <stop offset="60%" stopColor="#FF9500" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
          </defs>
          <polygon
            points="32,7 54,19 48,47 32,57 16,47 10,19"
            fill="#0D111D"
            fillOpacity="0.9"
            stroke="#FFB800"
            strokeOpacity="0.28"
            strokeWidth="1.4"
          />
          <polygon points="8,16 26,22 26,28 12,23" fill="url(#swProWingL)" />
          <polygon points="11,26 26,30 26,36 16,33" fill="url(#swProWingL)" fillOpacity="0.85" />
          <polygon points="56,16 38,22 38,28 52,23" fill="url(#swProWingR)" />
          <polygon points="53,26 38,30 38,36 48,33" fill="url(#swProWingR)" fillOpacity="0.85" />
          <polygon points="32,6 37,15 32,13 27,15" fill="#FFF5BA" />
          <polygon points="32,14 41,28 36,30 39,45 32,56 25,45 28,30 23,28" fill="url(#swProFlame)" />
          <polygon points="32,25 36.5,31.5 32,38 27.5,31.5" fill="#090C16" />
          <circle cx="32" cy="31.5" r="2.1" fill="#FFF3B0" />
        </svg>
        <span className="pointer-events-none absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_#FFB800]" />
      </div>

      {/* Stacked Esports Wordmark */}
      <div className="min-w-0 leading-none">
        <div className="flex items-center gap-1 whitespace-nowrap sm:gap-1.5">
          <span className="font-display text-base font-black uppercase tracking-wider text-white sm:text-xl">
            SQUAD
          </span>
          <span className="ax-booyah-text font-display text-base font-black uppercase tracking-wider sm:text-xl">
            WAR
          </span>
        </div>
        <div className="mt-0.5 hidden items-center gap-1 whitespace-nowrap min-[430px]:flex sm:gap-1.5">
          <span className="h-[2px] w-2.5 shrink-0 rounded-full bg-gradient-to-r from-amber-400 to-rose-500 sm:w-3" />
          <span className="font-mono text-[8px] font-bold uppercase tracking-[0.14em] text-amber-300/90 sm:text-[9px] sm:tracking-[0.18em]">
            Powered by Aryan Singh
          </span>
        </div>
      </div>
    </div>
  );
}
