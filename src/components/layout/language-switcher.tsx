'use client';

import { useLocale, useTranslations } from 'next-intl';
import { motion } from 'framer-motion';
import { Globe } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const locale = useLocale();
  const pathname = usePathname() || '/';
  const t = useTranslations('common');

  const options = [
    { id: 'en', label: 'EN' },
    { id: 'hi', label: 'हिन्दी' },
  ] as const;

  return (
    <div
      className="relative inline-flex items-center gap-0.5 rounded-full border border-amber-400/35 bg-slate-950/90 p-1 shadow-[0_0_18px_-6px_rgba(255,184,0,0.45)] backdrop-blur-md"
      role="group"
      aria-label={t('language')}
    >
      {!compact && (
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-400/15 text-amber-300">
          <Globe className="h-3.5 w-3.5" />
        </span>
      )}
      {options.map((opt) => {
        const active = locale === opt.id;
        return (
          <Link
            key={opt.id}
            href={pathname}
            locale={opt.id}
            className={`relative z-10 rounded-full px-3 py-1 font-display text-xs font-bold tracking-wider transition-colors ${
              active ? 'text-slate-950' : 'text-slate-300 hover:text-amber-200'
            }`}
          >
            {active && (
              <motion.span
                layoutId={compact ? 'lang-pill-mobile' : 'lang-pill-desktop'}
                transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                className="absolute inset-0 -z-10 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 shadow-[0_0_12px_rgba(255,184,0,0.55)]"
              />
            )}
            <span>{opt.label}</span>
          </Link>
        );
      })}
    </div>
  );
}
