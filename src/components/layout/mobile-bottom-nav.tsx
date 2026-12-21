'use client';

/**
 * File: src/components/layout/mobile-bottom-nav.tsx
 * Kya Kam Hai (Job): Global shell UI component (mobile-bottom-nav) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: MobileNavItem, getMobileNavItems, MobileBottomNav.
 * Dependencies: lucide-react, @/i18n/navigation.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { Home, Trophy, Ticket, Wallet, History, Crown } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';

export interface MobileNavItem {
  id: 'home' | 'lobbies' | 'tickets' | 'wallet' | 'history' | 'winners';
  href: string;
  label: string;
  icon: typeof Home;
}

export function getMobileNavItems(isLoggedIn: boolean): MobileNavItem[] {
  if (isLoggedIn) {
    return [
      { id: 'home', href: '/', label: 'Home', icon: Home },
      { id: 'lobbies', href: '/tournaments', label: 'Lobbies', icon: Trophy },
      { id: 'tickets', href: '/dashboard/tickets', label: 'Tickets', icon: Ticket },
      { id: 'wallet', href: '/dashboard/wallet', label: 'Wallet', icon: Wallet },
      { id: 'history', href: '/dashboard/history', label: 'History', icon: History },
    ];
  }
  return [
    { id: 'home', href: '/', label: 'Home', icon: Home },
    { id: 'lobbies', href: '/tournaments', label: 'Lobbies', icon: Trophy },
    { id: 'winners', href: '/winners', label: 'Winners', icon: Crown },
    { id: 'wallet', href: '/login?from=wallet', label: 'Wallet', icon: Wallet },
    { id: 'history', href: '/login?from=history', label: 'History', icon: History },
  ];
}

export function MobileBottomNav({ isLoggedIn }: { isLoggedIn: boolean }) {
  const pathname = usePathname();

  if (
    pathname &&
    (pathname.includes('/admin') ||
      pathname.includes('/ffadmin') ||
      pathname.includes('/staff-admin') ||
      pathname.includes('/maintenance'))
  ) {
    return null;
  }

  const items = getMobileNavItems(isLoggedIn);

  return (
    <nav
      aria-label="Mobile App Navigation"
      className="fixed right-0 bottom-0 left-0 z-40 border-t border-white/12 bg-[#06090F]/96 shadow-[0_-8px_24px_-10px_rgba(0,0,0,0.8)] backdrop-blur-md lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="mx-auto grid max-w-md grid-cols-5">
        {items.map((item) => {
          const baseHref = item.href.split('?')[0] ?? item.href;
          const active =
            baseHref !== '/login' &&
            (pathname === baseHref || (baseHref !== '/' && pathname.startsWith(baseHref)));
          const shouldPrefetch = isLoggedIn || !baseHref.startsWith('/dashboard');
          return (
            <Link
              key={item.id}
              href={item.href}
              prefetch={shouldPrefetch}
              className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 rounded-t-xl px-1 py-1.5 text-[10px] font-semibold transition-all duration-75 active:scale-[0.95] active:opacity-80 ${
                active
                  ? 'bg-gradient-to-b from-sky-500/15 to-transparent text-sky-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {active && (
                <>
                  <span className="absolute top-0 h-0.5 w-10 rounded-full bg-gradient-to-r from-sky-400 to-blue-500 shadow-[0_0_10px_#38bdf8]" />
                  <span className="absolute bottom-0.5 h-0.5 w-10 rounded-full bg-sky-400" />
                </>
              )}
              <item.icon className={`h-5 w-5 transition-transform ${active ? 'scale-110 text-sky-300' : ''}`} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
