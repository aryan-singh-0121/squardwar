'use client';

/**
 * File: src/components/admin/admin-sidebar-nav.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: AdminSidebarNav.
 * Key internal imports: @/i18n/navigation.
 * Client Component ('use client') | Hooks: useState, usePathname.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import {
  LayoutDashboard,
  Trophy,
  Users,
  ClipboardList,
  Gamepad2,
  BarChart3,
  Scale,
  Megaphone,
  Paintbrush,
  Image as ImageIcon,
  History,
  Coins,
  BellRing,
  MessageSquare,
  CreditCard,
  UserCog,
  Sparkles,
  BookOpen,
  SlidersHorizontal,
  ChevronDown,
} from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';

const NAV_SECTIONS = [
  {
    section: 'Match Operations',
    shortLabel: 'Matches',
    accent: 'text-cyan-400',
    dotBg: 'bg-cyan-400',
    cardBorder: 'border-cyan-500/20',
    headerBg: 'bg-cyan-500/10 text-cyan-300',
    badgeCls: 'border-cyan-500/30 bg-cyan-500/15 text-cyan-200',
    activeBg: 'bg-cyan-500/15 border-cyan-400/50 text-white shadow-sm shadow-cyan-500/10',
    items: [
      { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true, staffAllowed: true },
      { href: '/admin/tournaments', label: 'Tournaments & Rooms', icon: Trophy, staffAllowed: true },
      { href: '/admin/matches', label: 'Matches & Vault', icon: Gamepad2, staffAllowed: true },
      { href: '/admin/registrations', label: 'Registrations', icon: ClipboardList, staffAllowed: true },
      { href: '/admin/results', label: 'Scoreboard & Stats', icon: BarChart3, staffAllowed: true },
    ],
  },
  {
    section: 'Players & Support',
    shortLabel: 'Players',
    staffSection: 'Reports & Media',
    fatherSection: 'Players & Staff',
    accent: 'text-emerald-400',
    dotBg: 'bg-emerald-400',
    cardBorder: 'border-emerald-500/20',
    headerBg: 'bg-emerald-500/10 text-emerald-300',
    badgeCls: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-200',
    activeBg: 'bg-emerald-500/15 border-emerald-400/50 text-white shadow-sm shadow-emerald-500/10',
    items: [
      { href: '/admin/players', label: 'Players Directory', icon: Users, staffAllowed: false },
      { href: '/admin/disputes', label: 'Reports & Disputes', icon: Scale, staffAllowed: true },
      { href: '/admin/support', label: 'Support Chat', icon: MessageSquare, staffAllowed: false },
      { href: '/admin/staff', label: 'Staff Admins', icon: UserCog, staffAllowed: false },
      { href: '/admin/media', label: 'Media Library', icon: ImageIcon, staffAllowed: true },
    ],
  },
  {
    section: 'Wallet & Treasury',
    shortLabel: 'Wallet',
    accent: 'text-amber-400',
    dotBg: 'bg-amber-400',
    cardBorder: 'border-amber-500/20',
    headerBg: 'bg-amber-500/10 text-amber-300',
    badgeCls: 'border-amber-500/30 bg-amber-500/15 text-amber-200',
    activeBg: 'bg-amber-500/15 border-amber-400/50 text-white shadow-sm shadow-amber-500/10',
    items: [
      { href: '/admin/payments', label: 'UTR Payments', icon: CreditCard, staffAllowed: false },
      { href: '/admin/payouts', label: 'Withdrawals', icon: Coins, staffAllowed: false },
      { href: '/admin/tokens', label: 'Win Credit & Pool', icon: Sparkles, staffAllowed: false },
      { href: '/admin/ledger', label: 'Treasury Ledger', icon: BookOpen, staffAllowed: false },
    ],
  },
  {
    section: 'Site & System',
    shortLabel: 'System',
    accent: 'text-violet-400',
    dotBg: 'bg-violet-400',
    cardBorder: 'border-violet-500/20',
    headerBg: 'bg-violet-500/10 text-violet-300',
    badgeCls: 'border-violet-500/30 bg-violet-500/15 text-violet-200',
    activeBg: 'bg-violet-500/15 border-violet-400/50 text-white shadow-sm shadow-violet-500/10',
    items: [
      { href: '/admin/controls', label: 'Site Controls', icon: SlidersHorizontal, staffAllowed: false },
      { href: '/admin/notifications', label: 'Push Alerts', icon: BellRing, staffAllowed: false },
      { href: '/admin/announcements', label: 'Announcements', icon: Megaphone, staffAllowed: false },
      { href: '/admin/cms', label: 'Website CMS', icon: Paintbrush, staffAllowed: false },
      { href: '/admin/logs', label: 'Audit Logs', icon: History, staffAllowed: false },
    ],
  },
] as const;

export function AdminSidebarNav({ isSuperAdmin = true }: { isSuperAdmin?: boolean }) {
  const pathname = usePathname() ?? '/admin';
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const visibleSections = NAV_SECTIONS.map((group) => ({
    ...group,
    displayTitle: isSuperAdmin
      ? 'fatherSection' in group && group.fatherSection
        ? group.fatherSection
        : group.section
      : 'staffSection' in group && group.staffSection
        ? group.staffSection
        : group.section,
    items: group.items.filter((item) => isSuperAdmin || item.staffAllowed),
  })).filter((group) => group.items.length > 0);

  const activeGroup = visibleSections.find((g) =>
    g.items.some((item) =>
      'exact' in item && item.exact
        ? pathname === item.href
        : pathname === item.href || pathname.startsWith(`${item.href}/`)
    )
  );

  const activeItem = activeGroup?.items.find((item) =>
    'exact' in item && item.exact
      ? pathname === item.href
      : pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  const displayedSections =
    sectionFilter === 'all'
      ? visibleSections
      : visibleSections.filter((g) => g.section === sectionFilter);

  const toggleGroupCollapsed = (sectionKey: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }));
  };

  return (
    <div className="space-y-2.5">
      {/* Mobile / Tablet Menu Bar */}
      <button
        type="button"
        onClick={() => setMobileOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-700/90 bg-slate-900/95 px-3.5 py-2.5 text-left text-xs font-bold text-white transition hover:border-cyan-400/50 lg:hidden"
      >
        <div className="flex min-w-0 items-center gap-2">
          {activeItem ? (
            <activeItem.icon className={`h-4 w-4 shrink-0 ${activeGroup?.accent ?? 'text-amber-400'}`} />
          ) : null}
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-white">
              {activeItem?.label ?? 'Overview'}
            </p>
            {activeGroup && (
              <p className={`truncate text-[10px] font-semibold uppercase tracking-wider ${activeGroup.accent}`}>
                {activeGroup.displayTitle}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
            {mobileOpen ? 'Close' : 'Menu'}
          </span>
          <ChevronDown className={`h-4 w-4 text-amber-400 transition ${mobileOpen ? 'rotate-180' : ''}`} />
        </div>
      </button>

      {/* Quick Section Filter Strip inside Mobile/Tablet Menu */}
      {mobileOpen && visibleSections.length > 1 && (
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-950/85 p-2 lg:hidden">
          <button
            type="button"
            onClick={() => setSectionFilter('all')}
            className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
              sectionFilter === 'all'
                ? 'border-white/40 bg-white/15 text-white'
                : 'border-slate-800 bg-slate-900/75 text-slate-400 hover:text-white'
            }`}
          >
            All ({visibleSections.length})
          </button>
          {visibleSections.map((group) => (
            <button
              key={group.section}
              type="button"
              onClick={() => setSectionFilter(group.section)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                sectionFilter === group.section
                  ? group.badgeCls
                  : 'border-slate-800 bg-slate-900/75 text-slate-400 hover:text-white'
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${group.dotBg}`} />
              <span>{group.shortLabel}</span>
            </button>
          ))}
        </div>
      )}

      {/* Separated Section Cards */}
      <nav
        aria-label="Admin Navigation"
        className={`${mobileOpen ? 'grid' : 'hidden'} gap-3 sm:grid-cols-2 lg:grid lg:grid-cols-1`}
      >
        {displayedSections.map((group) => {
          const isCollapsed = Boolean(collapsedGroups[group.section]);
          const hasActiveInGroup = activeGroup?.section === group.section;

          return (
            <div
              key={group.section}
              className={`rounded-xl border ${
                hasActiveInGroup ? group.cardBorder : 'border-slate-800/85'
              } bg-slate-950/65 p-2`}
            >
              <button
                type="button"
                onClick={() => toggleGroupCollapsed(group.section)}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/[0.03] ${
                  !isCollapsed ? 'mb-1.5 border-b border-slate-800/75 pb-2' : ''
                }`}
              >
                <span className={`flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest ${group.accent}`}>
                  <span className={`h-2 w-2 rounded-full ${group.dotBg}`} />
                  <span>{group.displayTitle}</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold ${group.badgeCls}`}>
                    {group.items.length}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-slate-400 transition ${
                      isCollapsed ? '' : 'rotate-180'
                    }`}
                  />
                </span>
              </button>

              {!isCollapsed && (
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const isActive =
                      'exact' in item && item.exact
                        ? pathname === item.href
                        : pathname === item.href || pathname.startsWith(`${item.href}/`);

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-[13px] font-medium transition ${
                          isActive
                            ? group.activeBg
                            : 'border-transparent text-slate-300 hover:border-slate-800 hover:bg-slate-900/80 hover:text-white'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
                              isActive ? group.headerBg : 'bg-slate-900 text-slate-400'
                            }`}
                          >
                            <item.icon className="h-3.5 w-3.5" />
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>
                        {isActive && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${group.dotBg}`} />}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );
}
