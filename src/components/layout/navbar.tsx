'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Menu, X, ShieldCheck, LayoutDashboard, LogOut } from 'lucide-react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { LanguageSwitcher } from './language-switcher';
import { Button } from '@/components/ui/button';
import type { AdminRole } from '@/types/database';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import { getSupabasePublicConfig } from '@/lib/supabase/env';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import { LiveNotificationBell } from './notification-bell';
import { SquadWarLogo } from './brand-logo';

interface NavbarProps {
  siteName: string;
  logoUrl: string | null;
  isLoggedIn: boolean;
  userId?: string;
  unreadNotifications?: number;
  username?: string | null;
  roles: AdminRole[];
}

export function Navbar({
  siteName,
  logoUrl,
  isLoggedIn,
  userId,
  unreadNotifications = 0,
  username,
  roles,
}: NavbarProps) {
  const t = useTranslations('nav');
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    const key = `arenax_local_avatar_${userId}`;
    const syncAvatar = () => {
      try {
        setLocalAvatar(localStorage.getItem(key));
      } catch {
        setLocalAvatar(null);
      }
    };
    syncAvatar();
    window.addEventListener('arenax-avatar-updated', syncAvatar);
    return () => window.removeEventListener('arenax-avatar-updated', syncAvatar);
  }, [userId]);

  const navLinks = [
    { href: '/', label: t('home') },
    { href: '/tournaments', label: t('tournaments') },
    { href: '/leaderboard', label: t('leaderboard') },
    { href: '/winners', label: t('winners') },
    { href: '/rules', label: t('rules') },
    { href: '/contact', label: t('contact') },
  ];

  const handleLogout = async () => {
    const { configured } = getSupabasePublicConfig();
    if (configured) {
      const supabase = createBrowserSupabaseClient();
      await supabase.auth.signOut();
    }
    router.push('/');
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-[#060913]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <SquadWarLogo siteName={siteName} customLogoUrl={logoUrl} />
          </Link>

          <nav className="hidden items-center gap-1 lg:flex">
            {navLinks.map((item) => {
              const active = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/25'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-3 lg:flex">
          <LanguageSwitcher />
          {isLoggedIn && userId ? (
            <>
              <LiveNotificationBell userId={userId} initialUnread={unreadNotifications} />
              <Button variant="outline" size="sm" asChild className="gap-2">
                <Link href="/dashboard">
                  {localAvatar ? (
                    <img src={localAvatar} alt="Avatar" className="h-5 w-5 rounded-md object-cover" />
                  ) : (
                    <LayoutDashboard className="h-4 w-4 text-cyan-400" />
                  )}
                  <span>{username ? `@${username}` : t('dashboard')}</span>
                </Link>
              </Button>
              {isAnyAdmin(roles) && (
                <Button variant="secondary" size="sm" asChild>
                  <Link href="/admin">
                    <ShieldCheck className="h-4 w-4 text-violet-400" />
                    <span>{t('admin')}</span>
                  </Link>
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={handleLogout} aria-label={t('logout')}>
                <LogOut className="h-4 w-4" />
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/login">{t('login')}</Link>
              </Button>
              <Button size="sm" asChild className="gap-2">
                <Link href="/register">
                  <img
                    src={ARENAX_CHARACTERS.captain}
                    alt=""
                    width={20}
                    height={20}
                    loading="lazy"
                    decoding="async"
                    className="h-5 w-5 rounded object-cover"
                  />
                  <span>{t('register')}</span>
                </Link>
              </Button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          {isLoggedIn && userId && (
            <LiveNotificationBell userId={userId} initialUnread={unreadNotifications} />
          )}
          <LanguageSwitcher compact />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-200 cursor-pointer"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-800 bg-[#080d1b] px-4 py-4 lg:hidden">
          <nav className="flex flex-col gap-1.5">
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800/70"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-4 flex flex-col gap-2 border-t border-slate-800 pt-4">
            {isLoggedIn ? (
              <>
                <Button variant="outline" asChild onClick={() => setMobileOpen(false)}>
                  <Link href="/dashboard">{t('dashboard')}</Link>
                </Button>
                {isAnyAdmin(roles) && (
                  <Button variant="secondary" asChild onClick={() => setMobileOpen(false)}>
                    <Link href="/admin">{t('admin')}</Link>
                  </Button>
                )}
                <Button variant="ghost" onClick={handleLogout}>
                  {t('logout')}
                </Button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" asChild onClick={() => setMobileOpen(false)}>
                  <Link href="/login">{t('login')}</Link>
                </Button>
                <Button asChild onClick={() => setMobileOpen(false)}>
                  <Link href="/register">{t('register')}</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
