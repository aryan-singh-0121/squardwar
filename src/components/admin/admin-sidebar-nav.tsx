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
    section: 'Match Operations',
    accent: 'text-cyan-400',
    dotBg: 'bg-cyan-400',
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
    staffSection: 'Reports & Media',
    fatherSection: 'Players & Staff',
    accent: 'text-emerald-400',
    dotBg: 'bg-emerald-400',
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
    accent: 'text-amber-400',
    dotBg: 'bg-amber-400',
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
    accent: 'text-violet-400',
    dotBg: 'bg-violet-400',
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
        className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-slate-700/90 bg-slate-900/90 px-3.5 py-2.5 text-xs font-bold text-white lg:hidden"
      >
        <span className="truncate">Menu: {activeItem?.label ?? 'Overview'}</span>
        <ChevronDown className={`h-4 w-4 text-amber-400 transition ${mobileOpen ? 'rotate-180' : ''}`} />
      </button>

      <nav
        aria-label="Admin Navigation"
        className={`${mobileOpen ? 'grid' : 'hidden'} gap-4 sm:grid-cols-2 lg:grid lg:grid-cols-1`}
      >
        {visibleSections.map((group) => (
          <div key={group.section} className="space-y-1">
            <p className={`flex items-center gap-2 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest ${group.accent}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${group.dotBg}`} />
              <span>{group.displayTitle}</span>
            </p>
            <div className="space-y-0.5">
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
                    className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-[13px] font-medium transition ${
                      isActive
                        ? group.activeBg
                        : 'border-transparent text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <item.icon className={`h-4 w-4 shrink-0 ${isActive ? group.accent : 'text-slate-400'}`} />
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
