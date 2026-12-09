'use client';

import { Home, Trophy, Ticket, Wallet, MessageSquare, LogIn } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';

export function MobileBottomNav({ isLoggedIn }: { isLoggedIn: boolean }) {
  const pathname = usePathname();

  const items = isLoggedIn
    ? [
        { href: '/', label: 'Home', icon: Home },
        { href: '/tournaments', label: 'Lobbies', icon: Trophy },
        { href: '/dashboard/tickets', label: 'Tickets', icon: Ticket },
        { href: '/dashboard/wallet', label: 'Wallet', icon: Wallet },
        { href: '/dashboard/support', label: 'Chat', icon: MessageSquare },
      ]
    : [
        { href: '/', label: 'Home', icon: Home },
        { href: '/tournaments', label: 'Lobbies', icon: Trophy },
        { href: '/leaderboard', label: 'Ranks', icon: Ticket },
        { href: '/winners', label: 'Winners', icon: Wallet },
        { href: '/login', label: 'Sign In', icon: LogIn },
      ];

  return (
    <nav
      aria-label="Mobile App Navigation"
      className="fixed right-0 bottom-0 left-0 z-40 border-t border-amber-500/25 bg-[#08090F]/95 backdrop-blur-xl lg:hidden"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="mx-auto grid max-w-md grid-cols-5">
        {items.map((item) => {
          const active =
            pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-semibold transition ${
                active ? 'text-amber-300' : 'text-slate-400 hover:text-white'
              }`}
            >
              <item.icon className={`h-5 w-5 ${active ? 'text-amber-400' : ''}`} />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
