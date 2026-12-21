'use client';

/**
 * File: src/components/layout/guest-login-popup.tsx
 * Kya Kam Hai (Job): Global shell UI component (guest-login-popup) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: @/i18n/navigation, @/components/ui/button.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: GuestLoginPopup.
 * Dependencies: react, lucide-react, @/i18n/navigation, @/components/ui/button.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { LogIn, Sparkles, UserPlus, X } from 'lucide-react';
import { Link, usePathname } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';

const SESSION_KEY = 'sqw_guest_login_prompted_v1';
const AUTO_DISMISS_MS = 28_000;

const ALLOWED_EXPLORE_PATHS = ['/', '/tournaments'];

export function GuestLoginPopup() {
  const pathname = usePathname() ?? '/';
  const [open, setOpen] = useState(false);

  const isExploringTournaments =
    pathname === '/' ||
    ALLOWED_EXPLORE_PATHS.some((p) => p !== '/' && (pathname === p || pathname.startsWith(`${p}/`)));

  useEffect(() => {
    if (!isExploringTournaments) return;
    try {
      if (sessionStorage.getItem(SESSION_KEY) === '1') return;
    } catch {
      // Ignore storage unavailable
    }

    const showTimer = setTimeout(() => {
      try {
        sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        // Ignore storage unavailable
      }
      setOpen(true);
    }, 1500);

    return () => clearTimeout(showTimer);
  }, [isExploringTournaments]);

  useEffect(() => {
    if (!open) return;
    const hideTimer = setTimeout(() => setOpen(false), AUTO_DISMISS_MS);
    return () => clearTimeout(hideTimer);
  }, [open]);

  if (!isExploringTournaments || !open) return null;

  return (
    <div
      role="dialog"
      aria-label="Sign in to join tournaments"
      className="fixed right-3 bottom-20 left-3 z-40 mx-auto max-w-sm animate-in fade-in slide-in-from-bottom-4 duration-300 sm:left-auto sm:right-4 lg:bottom-4"
    >
      <div className="relative overflow-hidden rounded-2xl border border-amber-400/40 bg-[#0F1421]/96 p-4 shadow-[0_20px_50px_-14px_rgba(0,0,0,0.85)] backdrop-blur-xl">
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Close login prompt"
          className="absolute top-2.5 right-2.5 cursor-pointer rounded-lg border border-white/10 bg-white/[0.04] p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>

        <div className="flex items-start gap-3 pr-6">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="font-display text-sm font-bold text-white">Join Matches</p>
            <p className="text-xs leading-snug text-slate-300">
              Sign in to pick seats &amp; get Room ID.
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <Button
            size="sm"
            className="h-8 flex-1 rounded-xl border-0 bg-gradient-to-r from-amber-400 to-amber-500 text-xs font-bold text-slate-950 hover:brightness-105"
            asChild
            onClick={() => setOpen(false)}
          >
            <Link href="/login">
              <LogIn className="h-3.5 w-3.5" />
              <span>Login / Google</span>
            </Link>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-8 flex-1 rounded-xl border-white/15 bg-white/[0.04] text-xs font-semibold text-white hover:bg-white/10"
            asChild
            onClick={() => setOpen(false)}
          >
            <Link href="/register">
              <UserPlus className="h-3.5 w-3.5 text-cyan-300" />
              <span>Register</span>
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
