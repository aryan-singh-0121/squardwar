'use client';

import { LogOut } from 'lucide-react';
import { useLocale } from 'next-intl';
import { Button } from '@/components/ui/button';

export function FfadminLogoutButton() {
  const locale = useLocale();

  const handleLogout = async () => {
    await fetch('/api/v1/ffadmin/logout', { method: 'POST' });
    window.location.href = `/${locale}/ffadmin`;
  };

  return (
    <Button variant="outline" size="sm" onClick={handleLogout} className="w-full justify-center">
      <LogOut className="h-3.5 w-3.5 text-rose-400" />
      <span>Lock Admin Panel</span>
    </Button>
  );
}
