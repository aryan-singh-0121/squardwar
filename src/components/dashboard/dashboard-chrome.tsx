'use client';

/**
 * File: src/components/dashboard/dashboard-chrome.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (dashboard-chrome) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: @/i18n/navigation, @/components/ui/badge, @/components/dashboard/dashboard-nav-pills.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: DashboardStatusCard, DashboardChrome.
 * Dependencies: react, lucide-react, @/i18n/navigation, @/components/ui/badge, @/components/dashboard/dashboard-nav-pills.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import type { ReactNode } from 'react';
import { ShieldCheck } from 'lucide-react';
import { usePathname } from '@/i18n/navigation';
import { Badge } from '@/components/ui/badge';
import { DashboardNavPills } from '@/components/dashboard/dashboard-nav-pills';

export function DashboardStatusCard({
  displayUserId,
  userCode,
  isProfileVerified,
  isFrozen = false,
  isPaused = false,
  withdrawPaused = false,
}: {
  displayUserId: string;
  userCode: string;
  isProfileVerified: boolean;
  isFrozen?: boolean;
  isPaused?: boolean;
  withdrawPaused?: boolean;
}) {
  return (
    <div className="ax-glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm">
        <span className="font-mono text-slate-300">
          User ID: <strong className="text-white">@{displayUserId}</strong>
        </span>
        <span className="font-mono text-slate-300">
          Account ID: <strong className="text-amber-300">#{userCode}</strong>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {isProfileVerified && (
          <Badge
            variant="success"
            className="gap-1 border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified
          </Badge>
        )}
        {isFrozen && <Badge variant="danger">Frozen</Badge>}
        {isPaused && <Badge variant="warning">Paused</Badge>}
        {withdrawPaused && <Badge variant="warning">Withdraw Paused</Badge>}
      </div>
    </div>
  );
}

export function DashboardChrome({
  statusCard,
  children,
}: {
  statusCard: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? '/dashboard';
  const hideSubNavAndId =
    pathname.startsWith('/dashboard/wallet') ||
    pathname.startsWith('/dashboard/history') ||
    pathname.startsWith('/dashboard/notifications') ||
    pathname.startsWith('/dashboard/profile');

  return (
    <div className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-6 sm:py-6 lg:px-8">
      {!hideSubNavAndId && (
        <>
          {statusCard}
          <DashboardNavPills />
        </>
      )}

      <div className="min-w-0 space-y-6">{children}</div>
    </div>
  );
}
