'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { motion } from 'framer-motion';
import {
  ShieldCheck,
  LogOut,
  Home,
  Trophy,
  Crown,
  Scale,
  Mail,
  Download,
  UserRound,
} from 'lucide-react';
import { SQUADWAR_APK_DOWNLOAD_URL } from '@/lib/constants/app-download';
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
  const [localAvatar, setLocalAvatar] = useState<string | null>(null);
  const [isMobileWebView, setIsMobileWebView] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const ua = navigator.userAgent || '';
        const standalone =
          window.matchMedia?.('(display-mode: standalone)').matches ||
          (navigator as Navigator & { standalone?: boolean }).standalone === true;
        const webview = /; wv\)|\bwv\b|WebView/i.test(ua);
        if (standalone || webview) {
          setIsMobileWebView(true);
        }
      } catch {
        // Ignore detector errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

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
    { href: '/', label: t('home'), icon: Home },
    { href: '/tournaments', label: t('tournaments'), icon: Trophy },
    { href: '/winners', label: 'Winners & Ranks', icon: Crown },
    { href: '/rules', label: t('rules'), icon: Scale },
    { href: '/contact', label: t('contact'), icon: Mail },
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
    <header
      data-webview={isMobileWebView ? 'true' : undefined}
      className="ax-safe-header-top sticky top-0 z-50 border-b border-white/[0.08] bg-[#060913]/82 shadow-[0_8px_32px_-16px_rgba(0,0,0,0.85)] backdrop-blur-2xl"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/45 to-transparent"
      />
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-2.5 sm:h-16 sm:gap-3 sm:px-6 lg:px-6">
        <div className="flex min-w-0 shrink items-center gap-3 2xl:gap-6">
          <Link href="/" className="flex min-w-0 shrink items-center gap-2 transition-transform hover:scale-[1.01]">
            <SquadWarLogo siteName={siteName} customLogoUrl={logoUrl} />
          </Link>

          <nav className="hidden items-center gap-0.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-1 lg:flex">
            {navLinks.map((item) => {
              const active = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
              const compactLabel = item.href === '/rules' ? 'Rules' : item.label;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors 2xl:px-3 2xl:text-sm ${
                    active ? 'text-amber-200' : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="navbar-active-pill"
                      transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                      className="absolute inset-0 -z-10 rounded-lg border border-amber-400/35 bg-gradient-to-r from-amber-500/18 to-orange-500/12 shadow-[0_0_16px_-6px_rgba(255,184,0,0.5)]"
                    />
                  )}
                  <item.icon
                    className={`hidden h-3.5 w-3.5 shrink-0 2xl:block ${active ? 'text-amber-300' : 'text-slate-400'}`}
                  />
                  <span className="2xl:hidden">{compactLabel}</span>
                  <span className="hidden 2xl:inline">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
          <LanguageSwitcher compact />
          <a
            href={SQUADWAR_APK_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Download Squad War Android App (APK)"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-2.5 text-xs font-semibold text-cyan-200 transition hover:border-cyan-300/60 hover:bg-cyan-500/20"
          >
            <Download className="h-3.5 w-3.5 text-cyan-300" />
            <span className="hidden xl:inline">APK</span>
          </a>
          {isLoggedIn && userId ? (
            <>
              <LiveNotificationBell userId={userId} initialUnread={unreadNotifications} />
              <Button variant="outline" size="sm" asChild className="h-9 gap-1.5 px-2.5">
                <Link href="/dashboard/profile">
                  {localAvatar ? (
                    <img src={localAvatar} alt="Profile Avatar" className="h-5 w-5 shrink-0 rounded-full object-cover" />
                  ) : (
                    <UserRound className="h-4 w-4 shrink-0 text-amber-300" />
                  )}
                  <span className="max-w-[96px] truncate 2xl:max-w-[130px]">
                    {username ? `@${username}` : 'Profile'}
                  </span>
                </Link>
              </Button>
              {isAnyAdmin(roles) && (
                <Button variant="secondary" size="sm" asChild className="h-9 px-2.5">
                  <Link href="/admin">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-violet-400" />
                    <span className="hidden 2xl:inline">{t('admin')}</span>
                    <span className="2xl:hidden">Admin</span>
                  </Link>
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={handleLogout} aria-label={t('logout')} className="h-9 px-2">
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

        <div className="flex shrink-0 items-center gap-1 lg:hidden">
          <a
            href={SQUADWAR_APK_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download Squad War Android APK"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/12 text-[10px] font-bold text-cyan-200 transition hover:border-cyan-300/60 hover:bg-cyan-500/20 sm:w-auto sm:px-2"
          >
            <Download className="h-3.5 w-3.5 text-cyan-300" />
            <span className="hidden sm:inline">APK</span>
          </a>
          {isLoggedIn && userId && (
            <LiveNotificationBell userId={userId} initialUnread={unreadNotifications} />
          )}
          <LanguageSwitcher compact />
          <Link
            href="/dashboard/profile"
            aria-label="User Profile"
            title={isLoggedIn && username ? `Profile (@${username})` : 'Player Profile & Settings'}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-amber-400/40 bg-slate-900 text-amber-300 transition hover:border-amber-300 hover:bg-slate-800"
          >
            {isLoggedIn && localAvatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={localAvatar} alt="User Profile" className="h-full w-full object-cover" />
            ) : isLoggedIn && username ? (
              <span className="font-display text-[11px] font-bold uppercase text-amber-200">
                {username.slice(0, 2)}
              </span>
            ) : (
              <UserRound className="h-4 w-4" />
            )}
          </Link>
        </div>
      </div>
    </header>
  );
}
