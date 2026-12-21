'use client';

/**
 * File: src/components/dashboard/dashboard-nav-pills.tsx
 * Purpose: Player Dashboard interactive client component for wallet, teams, tickets, and profile flows.
 * Exports: DashboardNavPills.
 * Key internal imports: @/i18n/navigation.
 * Client Component ('use client') | Hooks: usePathname.
 * Scope: Mounted inside authenticated /[locale]/dashboard/* pages under DashboardChrome.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { LayoutDashboard, Ticket, Wallet, History, UserCheck, Settings } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';

const DASHBOARD_TABS = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/dashboard/tickets', label: 'Match Tickets', icon: Ticket, exact: false },
  { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet, exact: false },
  { href: '/dashboard/history', label: 'History', icon: History, exact: false },
  { href: '/dashboard/profile', label: 'FF Profile', icon: UserCheck, exact: false },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings, exact: false },
] as const;

export function DashboardNavPills() {
  const pathname = usePathname() ?? '/dashboard';

  return (
    <nav
      aria-label="Dashboard Sections"
      className="ax-no-scrollbar flex flex-nowrap items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-[#080C18]/90 p-1.5 sm:flex-wrap sm:overflow-visible"
    >
      {DASHBOARD_TABS.map((tab) => {
        const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              active
                ? 'border border-cyan-400/50 bg-cyan-500/15 text-cyan-200 shadow-sm'
                : 'border border-transparent text-slate-300 hover:bg-white/[0.05] hover:text-white'
            }`}
          >
            <tab.icon className={`h-3.5 w-3.5 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
