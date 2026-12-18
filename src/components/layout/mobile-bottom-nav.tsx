'use client';

import { Home, Trophy, Ticket, Wallet, History, Crown } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';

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

  const items = isLoggedIn
    ? [
        { href: '/', label: 'Home', icon: Home },
        { href: '/tournaments', label: 'Lobbies', icon: Trophy },
        { href: '/dashboard/tickets', label: 'Tickets', icon: Ticket },
        { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet },
        { href: '/dashboard/history', label: 'History', icon: History },
      ]
    : [
        { href: '/', label: 'Home', icon: Home },
        { href: '/tournaments', label: 'Lobbies', icon: Trophy },
        { href: '/dashboard/history', label: 'History', icon: History },
        { href: '/winners', label: 'Winners', icon: Crown },
        { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet },
      ];

  return (
    <nav
      aria-label="Mobile App Navigation"
      className="fixed right-0 bottom-0 left-0 z-40 border-t border-white/12 bg-[#070b16]/92 shadow-[0_-10px_30px_-10px_rgba(0,0,0,0.8)] backdrop-blur-2xl lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="mx-auto grid max-w-md grid-cols-5">
        {items.map((item) => {
          const active =
            pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
          const shouldPrefetch = isLoggedIn || !item.href.startsWith('/dashboard');
          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={shouldPrefetch}
              className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 rounded-t-xl px-1 py-1.5 text-[10px] font-semibold transition-all duration-75 active:scale-[0.95] active:opacity-80 ${
                active
                  ? 'bg-gradient-to-b from-amber-500/15 to-transparent text-amber-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {active && (
                <>
                  <span className="absolute top-0 h-0.5 w-10 rounded-full bg-gradient-to-r from-amber-400 to-orange-500 shadow-[0_0_10px_#fbbf24]" />
                  <span className="absolute bottom-0.5 h-0.5 w-10 rounded-full bg-amber-400" />
                </>
              )}
              <item.icon className={`h-5 w-5 transition-transform ${active ? 'scale-110 text-amber-300' : ''}`} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
