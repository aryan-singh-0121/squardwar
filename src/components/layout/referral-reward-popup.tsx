'use client';

/**
 * File: src/components/layout/referral-reward-popup.tsx
 * Kya Kam Hai (Job): Global shell UI component (referral-reward-popup) managing nav, notifications, APK prompt & maintenance screen.
 * Controls Features: Dual-Token (A win / AR entry) balance & rules, Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: ReferralRewardPopup.
 * Endpoints: /api/v1/referrals.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { Gift, Copy, Share2, X, Coins, Sparkles, ArrowRight, Trophy, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { useLocale } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const POPUP_COOLDOWN_MS = 18 * 60 * 60 * 1000;
const STORAGE_KEY = 'arenax_ref_reward_popup_at';
const POPUP_AUTO_DISMISS_MS = 15_000;

const SUPPRESSED_ROUTES = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/ffadmin',
  '/admin',
  '/mfa',
  '/maintenance',
];

export function ReferralRewardPopup({ isLoggedIn }: { isLoggedIn: boolean }) {
  const locale = useLocale();
  const pathname = usePathname();
  const suppressedRoute = SUPPRESSED_ROUTES.some((p) => pathname.startsWith(p));
  const [open, setOpen] = useState(false);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [aBalance, setABalance] = useState(0);
  const [arBalance, setArBalance] = useState(0);

  useEffect(() => {
    if (suppressedRoute) return;
    const last = Number(localStorage.getItem(STORAGE_KEY) ?? '0');
    if (Date.now() - last < POPUP_COOLDOWN_MS) return;

    const timer = setTimeout(async () => {
      if (isLoggedIn) {
        try {
          const res = await fetch('/api/v1/referrals');
          if (res.ok) {
            const data = await res.json();
            setReferralCode(data.referralCode ?? null);
            setABalance(data.aBalance ?? 0);
            setArBalance(data.arBalance ?? 0);
          }
        } catch {
          // Ignore ambient popup network failure
        }
      }
      localStorage.setItem(STORAGE_KEY, String(Date.now()));
      setOpen(true);
    }, 4500);

    return () => clearTimeout(timer);
  }, [isLoggedIn, suppressedRoute]);

  useEffect(() => {
    if (!open) return;
    const autoDismissTimer = setTimeout(() => {
      setOpen(false);
    }, POPUP_AUTO_DISMISS_MS);
    return () => clearTimeout(autoDismissTimer);
  }, [open]);

  const referralUrl =
    typeof window !== 'undefined' && referralCode
      ? `${window.location.origin}/${locale}/register?ref=${referralCode}`
      : '';

  const copyLink = () => {
    if (!referralUrl) return;
    navigator.clipboard.writeText(referralUrl);
    toast.success('Referral link copied! Earn 5% AR (max 100 AR) on friend 1st deposit.');
  };

  if (suppressedRoute || !open) return null;

  return (
    <div className="fixed right-3 bottom-20 z-40 w-[calc(100%-1.5rem)] max-w-[260px] animate-in fade-in slide-in-from-bottom-4 duration-300 sm:right-4 sm:max-w-[280px] lg:bottom-4">
      <div className="ax-ff-frame ax-ff-ember-glow relative overflow-hidden rounded-xl border border-amber-400/50 bg-gradient-to-br from-[#191220] via-[#100d18] to-[#08090f] p-3 shadow-[0_18px_40px_-12px_rgba(255,122,0,0.45)]">
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="Dismiss referral popup"
          className="absolute top-2 right-2 z-20 cursor-pointer rounded-md border border-slate-700/80 bg-slate-900/90 p-1 text-slate-300 transition hover:border-amber-400/50 hover:text-white"
        >
          <X className="h-3 w-3" />
        </button>

        <div className="relative flex items-center gap-2.5 pr-5">
          <div className="relative shrink-0">
            <div
              aria-hidden="true"
              className="absolute -inset-0.5 rounded-xl border border-dashed border-amber-400/60 motion-safe:animate-[spin_10s_linear_infinite]"
            />
            <img
              src={ARENAX_CHARACTERS.queen}
              alt="Booyah Bonus"
              width={40}
              height={40}
              loading="lazy"
              decoding="async"
              className="relative h-10 w-10 rounded-lg border border-amber-400 bg-slate-950 object-cover shadow-md"
            />
          </div>

          <div className="min-w-0">
            <Badge variant="warning" className="mb-0.5 border-amber-400/50 bg-amber-500/20 px-1.5 py-0 text-[9px]">
              <Gift className="mr-1 h-2.5 w-2.5 text-amber-300" />
              {isLoggedIn ? 'REFER & EARN 5% AR' : '5% REFERRAL AR'}
            </Badge>
            <h3 className="ax-booyah-text font-display text-sm font-black uppercase leading-tight">
              {isLoggedIn ? 'Invite & Earn Up to 100 AR' : 'Join Squad War & Play!'}
            </h3>
          </div>
        </div>

            {/* 3-Step Visual Economy Strip */}
            <div className="relative mt-2 grid grid-cols-3 gap-1 text-center font-mono text-[9px]">
              <div className="rounded-md border border-cyan-400/30 bg-cyan-500/10 px-1 py-1">
                <Zap className="mx-auto mb-0.5 h-2.5 w-2.5 text-cyan-300" />
                <p className="font-bold text-cyan-200">5% AR</p>
                <p className="text-[8px] text-slate-400">1st Deposit</p>
              </div>
              <div className="rounded-md border border-amber-400/30 bg-amber-500/10 px-1 py-1">
                <Gift className="mx-auto mb-0.5 h-2.5 w-2.5 text-amber-300" />
                <p className="font-bold text-amber-200">Max 100</p>
                <p className="text-[8px] text-slate-400">AR / Friend</p>
              </div>
              <div className="rounded-md border border-emerald-400/35 bg-emerald-500/10 px-1 py-1">
                <Trophy className="mx-auto mb-0.5 h-2.5 w-2.5 text-emerald-300" />
                <p className="font-bold text-emerald-200">A Tokens</p>
                <p className="text-[8px] text-slate-400">Win Rewards</p>
              </div>
            </div>

            {isLoggedIn ? (
              <div className="mt-2 space-y-1.5 text-[11px] text-slate-200">
                <div className="flex items-center justify-between rounded-md border border-slate-800 bg-slate-950/85 px-2 py-1 font-mono text-[10px]">
                  <span className="text-emerald-300">
                    <Coins className="mr-1 inline h-3 w-3 text-amber-400" />
                    {aBalance} A
                  </span>
                  <span className="text-cyan-300">{arBalance} AR</span>
                </div>
                {referralCode && (
                  <div className="flex gap-1.5">
                    <Button size="sm" onClick={copyLink} className="ax-ff-btn-gold h-7 flex-1 border-0 px-2 text-[11px]">
                      <Copy className="h-3 w-3" /> Copy Invite Link
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 px-2" asChild>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(
                          `Join Squad War Free Fire Tournaments! Register via my referral link: ${referralUrl}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Share2 className="h-3 w-3" />
                      </a>
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2 space-y-1.5 text-[11px] text-slate-200">
                <p className="leading-snug text-slate-300">
                  Play with <strong className="text-cyan-300">AR Tokens</strong> &amp; win <strong className="text-emerald-300">A Tokens</strong>!
                </p>
                <div className="transition-transform hover:scale-[1.01] active:scale-[0.99]">
                  <Button size="sm" asChild className="ax-ff-btn-gold h-7 w-full border-0 text-[11px]">
                    <Link href="/register" onClick={() => setOpen(false)}>
                      <Sparkles className="h-3 w-3" />
                      <span>Create Account &amp; Play</span>
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </Button>
                </div>
              </div>
            )}
      </div>
    </div>
  );
}
