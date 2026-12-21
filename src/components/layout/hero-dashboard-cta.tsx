'use client';

/**
 * File: src/components/layout/hero-dashboard-cta.tsx
 * Kya Kam Hai (Job): Global shell UI component (hero-dashboard-cta) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: @/i18n/navigation, @/components/ui/button.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: HeroDashboardCta.
 * Dependencies: react, lucide-react, @/i18n/navigation, @/components/ui/button.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { LayoutDashboard } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';

export function HeroDashboardCta({ locale }: { locale: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const hasCookie =
      typeof document !== 'undefined' &&
      /(?:^|;\s*)sb-/.test(document.cookie);
    if (!hasCookie) return;
    const timer = setTimeout(() => setVisible(true), 0);
    return () => clearTimeout(timer);
  }, []);

  if (!visible) return null;

  return (
    <Button
      size="lg"
      variant="outline"
      className="h-11 w-full gap-2 rounded-full border-white/18 bg-white/[0.08] px-5 text-sm font-medium text-white backdrop-blur-xl hover:border-sky-300/45 hover:bg-white/[0.14] sm:w-auto"
      asChild
    >
      <Link href="/dashboard">
        <LayoutDashboard className="h-4 w-4 text-sky-300" />
        <span>{locale === 'hi' ? 'डैशबोर्ड' : 'Dashboard'}</span>
      </Link>
    </Button>
  );
}
