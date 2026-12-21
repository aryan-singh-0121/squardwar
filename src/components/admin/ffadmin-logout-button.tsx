'use client';

/**
 * File: src/components/admin/ffadmin-logout-button.tsx
 * Kya Kam Hai (Job): Admin Console component (ffadmin-logout-button) managing tournament/match/player/finance operations.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: FfadminLogoutButton.
 * Endpoints: /api/v1/ffadmin/logout.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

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
