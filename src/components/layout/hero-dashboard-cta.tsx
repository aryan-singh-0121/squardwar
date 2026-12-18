'use client';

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
      className="h-11 gap-2 rounded-xl border-white/15 bg-[#121723]/90 px-4 text-sm text-white hover:bg-[#192030]"
      asChild
    >
      <Link href="/dashboard">
        <LayoutDashboard className="h-4 w-4 text-amber-300" />
        <span>{locale === 'hi' ? 'डैशबोर्ड' : 'Dashboard'}</span>
      </Link>
    </Button>
  );
}
