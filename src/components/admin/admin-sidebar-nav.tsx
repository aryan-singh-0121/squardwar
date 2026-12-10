'use client';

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
} from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';

const NAV_SECTIONS = [
  {
    section: 'Tournaments & Rooms',
    accent: 'text-cyan-400',
    borderAccent: 'border-cyan-500/20',
    activeBg: 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200',
    items: [
      { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true, staffAllowed: true },
      { href: '/admin/tournaments', label: 'Tournaments', icon: Trophy, staffAllowed: true },
      { href: '/admin/matches', label: 'Matches & Room Seats', icon: Gamepad2, staffAllowed: true },
      { href: '/admin/results', label: 'Results & Scoring', icon: BarChart3, staffAllowed: true },
    ],
  },
  {
    section: 'Match Review & Media',
    staffSection: 'Match Review & Media',
    fatherSection: 'Players, Staff & Reviews',
    accent: 'text-emerald-400',
    borderAccent: 'border-emerald-500/20',
    activeBg: 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200',
    items: [
      { href: '/admin/registrations', label: 'Registrations Review', icon: ClipboardList, staffAllowed: true },
      { href: '/admin/disputes', label: 'Reports & Disputes', icon: Scale, staffAllowed: true },
      { href: '/admin/media', label: 'Match Media Library', icon: ImageIcon, staffAllowed: true },
      { href: '/admin/players', label: 'User Profiles (6-Digit ID)', icon: Users, staffAllowed: false },
      { href: '/admin/staff', label: 'Staff Admins (/staff-admin)', icon: UserCog, staffAllowed: false },
      { href: '/admin/support', label: 'Support Chat', icon: MessageSquare, staffAllowed: false },
    ],
  },
  {
    section: 'Payments & Wallet',
    accent: 'text-amber-400',
    borderAccent: 'border-amber-500/20',
    activeBg: 'bg-amber-500/15 border-amber-400/50 text-amber-200',
    items: [
      { href: '/admin/payments', label: 'Payments & UPI Auto-Verify', icon: CreditCard, staffAllowed: false },
      { href: '/admin/payouts', label: 'Tokens & Withdrawals', icon: Coins, staffAllowed: false },
    ],
  },
  {
    section: 'Alerts, CMS & System',
    accent: 'text-violet-400',
    borderAccent: 'border-violet-500/20',
    activeBg: 'bg-violet-500/15 border-violet-400/50 text-violet-200',
    items: [
      { href: '/admin/notifications', label: 'Push Alerts', icon: BellRing, staffAllowed: false },
      { href: '/admin/announcements', label: 'Announcements', icon: Megaphone, staffAllowed: false },
      { href: '/admin/cms', label: 'Website Editor (CMS)', icon: Paintbrush, staffAllowed: false },
      { href: '/admin/logs', label: 'Audit Logs & Cache (10d)', icon: History, staffAllowed: false },
    ],
  },
] as const;

export function AdminSidebarNav({ isSuperAdmin = true }: { isSuperAdmin?: boolean }) {
  const pathname = usePathname() ?? '/admin';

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

  return (
    <nav aria-label="Admin Navigation" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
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
  );
}
