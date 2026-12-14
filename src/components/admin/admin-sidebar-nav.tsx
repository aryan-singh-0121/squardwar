'use client';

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
    section: '1. Tournaments & Lobbies',
    accent: 'text-cyan-400',
    borderAccent: 'border-cyan-500/20',
    activeBg: 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200',
    items: [
      { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true, staffAllowed: true },
      { href: '/admin/tournaments', label: 'Tournaments & Rooms', icon: Trophy, staffAllowed: true },
      { href: '/admin/matches', label: 'Matches & Results', icon: Gamepad2, staffAllowed: true },
      { href: '/admin/registrations', label: 'Registrations Check', icon: ClipboardList, staffAllowed: true },
      { href: '/admin/results', label: 'Scoreboard & Stats', icon: BarChart3, staffAllowed: true },
    ],
  },
  {
    section: '2. Reports & Players',
    staffSection: '2. Reports & Media',
    fatherSection: '2. User Profiles, Reports & Staff',
    accent: 'text-emerald-400',
    borderAccent: 'border-emerald-500/20',
    activeBg: 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200',
    items: [
      { href: '/admin/players', label: 'User Profiles & Tokens', icon: Users, staffAllowed: false },
      { href: '/admin/disputes', label: 'Player Reports & Disputes', icon: Scale, staffAllowed: true },
      { href: '/admin/support', label: 'User Feedback & Support', icon: MessageSquare, staffAllowed: false },
      { href: '/admin/staff', label: 'Staff Admins (/staff-admin)', icon: UserCog, staffAllowed: false },
      { href: '/admin/media', label: 'Match Media Library', icon: ImageIcon, staffAllowed: true },
    ],
  },
  {
    section: '3. Add Money, Payouts & 10K Pool',
    accent: 'text-amber-400',
    borderAccent: 'border-amber-500/20',
    activeBg: 'bg-amber-500/15 border-amber-400/50 text-amber-200',
    items: [
      { href: '/admin/payments', label: 'Add Money (UTR Queue)', icon: CreditCard, staffAllowed: false },
      { href: '/admin/payouts', label: 'A-Token Withdrawals', icon: Coins, staffAllowed: false },
      { href: '/admin/tokens', label: 'Bulk Win Credit & Pool', icon: Sparkles, staffAllowed: false },
      { href: '/admin/ledger', label: 'Treasury & Ledger (10K)', icon: BookOpen, staffAllowed: false },
    ],
  },
  {
    section: '4. Maintenance, Alerts & Site',
    accent: 'text-violet-400',
    borderAccent: 'border-violet-500/20',
    activeBg: 'bg-violet-500/15 border-violet-400/50 text-violet-200',
    items: [
      { href: '/admin/controls', label: 'Maintenance & Switches', icon: SlidersHorizontal, staffAllowed: false },
      { href: '/admin/notifications', label: 'Push Alerts', icon: BellRing, staffAllowed: false },
      { href: '/admin/announcements', label: 'Announcements', icon: Megaphone, staffAllowed: false },
      { href: '/admin/cms', label: 'Website Editor (CMS)', icon: Paintbrush, staffAllowed: false },
      { href: '/admin/logs', label: 'Audit Logs & Storage', icon: History, staffAllowed: false },
    ],
  },
] as const;

export function AdminSidebarNav({ isSuperAdmin = true }: { isSuperAdmin?: boolean }) {
  const pathname = usePathname() ?? '/admin';
  const [mobileOpen, setMobileOpen] = useState(false);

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

  const activeItem = visibleSections
    .flatMap((g) => g.items)
    .find((item) =>
      'exact' in item && item.exact
        ? pathname === item.href
        : pathname === item.href || pathname.startsWith(`${item.href}/`)
    );

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setMobileOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs font-bold text-white lg:hidden"
      >
        <span className="truncate">Section: {activeItem?.label ?? 'Overview'}</span>
        <ChevronDown className={`h-4 w-4 text-amber-400 transition ${mobileOpen ? 'rotate-180' : ''}`} />
      </button>

      <nav
        aria-label="Admin Navigation"
        className={`${mobileOpen ? 'grid' : 'hidden'} gap-3 sm:grid-cols-2 lg:grid lg:grid-cols-1`}
      >
        {visibleSections.map((group) => (
          <div
            key={group.section}
            className={`rounded-xl border ${group.borderAccent} bg-slate-950/55 p-2.5 space-y-1.5`}
          >
            <p className={`px-2 font-mono text-[10px] font-bold uppercase tracking-widest ${group.accent}`}>
              {group.displayTitle}
            </p>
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
                    className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition sm:text-[13px] ${
                      isActive
                        ? group.activeBg
                        : 'border-transparent text-slate-300 hover:border-slate-700/70 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <item.icon className={`h-4 w-4 shrink-0 ${group.accent}`} />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );
}
