'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Gift, Copy, Share2, X, Coins, Sparkles, ArrowRight, Trophy, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { useLocale } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

const POPUP_COOLDOWN_MS = 18 * 60 * 60 * 1000;
const STORAGE_KEY = 'arenax_ref_reward_popup_at';
const POPUP_AUTO_DISMISS_MS = 40_000;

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
  const [arBalance, setArBalance] = useState(9);

  useEffect(() => {
    if (suppressedRoute) return;
    const last = Number(localStorage.getItem(STORAGE_KEY) ?? '0');
    if (Date.now() - last < POPUP_COOLDOWN_MS) return;

    const timer = setTimeout(async () => {
      if (isLoggedIn) {
        try {
          const pendingRef = localStorage.getItem('arenax_pending_ref');
          const url = pendingRef
            ? `/api/v1/referrals?ref=${encodeURIComponent(pendingRef)}`
            : '/api/v1/referrals';
          const res = await fetch(url);
          if (res.ok) {
            const data = await res.json();
            setReferralCode(data.referralCode ?? null);
            setABalance(data.aBalance ?? 0);
            setArBalance(data.arBalance ?? 9);
            if (pendingRef) localStorage.removeItem('arenax_pending_ref');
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
    toast.success('Referral link copied! Earn +9 AR per signup + 5% AR on wins.');
  };

  if (suppressedRoute) return null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: 48, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 36, scale: 0.92 }}
          transition={{ type: 'spring', stiffness: 260, damping: 22 }}
          className="fixed right-3 bottom-20 z-40 w-[calc(100%-1.5rem)] max-w-xs sm:right-4 sm:max-w-sm lg:bottom-6"
        >
          <div className="ax-ff-frame ax-ff-ember-glow relative overflow-hidden rounded-2xl border border-amber-400/50 bg-gradient-to-br from-[#191220] via-[#100d18] to-[#08090f] p-5 shadow-[0_24px_60px_-15px_rgba(255,122,0,0.55)]">
            {/* Animated ember sweep shimmer */}
            <motion.div
              aria-hidden="true"
              animate={{ x: ['-120%', '220%'] }}
              transition={{ duration: 3.4, repeat: Infinity, repeatDelay: 2.2, ease: 'easeInOut' }}
              className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-amber-400/12 to-transparent"
            />

            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Dismiss referral popup"
              className="absolute top-3 right-3 z-20 cursor-pointer rounded-lg border border-slate-700/80 bg-slate-900/90 p-1.5 text-slate-300 transition hover:border-amber-400/50 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>

            <div className="relative flex items-center gap-3.5 pr-6">
              <div className="relative shrink-0">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
                  className="absolute -inset-1 rounded-2xl border border-dashed border-amber-400/60"
                />
                <motion.img
                  animate={{ y: [0, -2, 0] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                  src={ARENAX_CHARACTERS.queen}
                  alt="Booyah Bonus"
                  className="relative h-15 w-15 rounded-xl border-2 border-amber-400 bg-slate-950 object-cover shadow-lg"
                />
              </div>

              <div>
                <motion.div
                  animate={{ scale: [1, 1.04, 1] }}
                  transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                  className="inline-block"
                >
                  <Badge variant="warning" className="mb-1 border-amber-400/50 bg-amber-500/20">
                    <Gift className="mr-1 h-3 w-3 text-amber-300" />
                    {isLoggedIn ? 'REFER & EARN +9 AR' : '9 FREE AR TOKENS DROP'}
                  </Badge>
                </motion.div>
                <h3 className="ax-booyah-text font-display text-xl font-black uppercase leading-tight">
                  {isLoggedIn ? 'Invite Squads. Win A Tokens!' : 'Join Free & Claim 9 AR!'}
                </h3>
              </div>
            </div>

            {/* 3-Step Visual Economy Strip */}
            <div className="relative mt-3.5 grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
              <div className="rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-2">
                <Zap className="mx-auto mb-0.5 h-3.5 w-3.5 text-cyan-300" />
                <p className="font-bold text-cyan-200">+9 AR</p>
                <p className="text-[9px] text-slate-400">Account Open</p>
              </div>
              <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-1.5 py-2">
                <Gift className="mx-auto mb-0.5 h-3.5 w-3.5 text-amber-300" />
                <p className="font-bold text-amber-200">+9 AR</p>
                <p className="text-[9px] text-slate-400">Per Referral</p>
              </div>
              <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-1.5 py-2">
                <Trophy className="mx-auto mb-0.5 h-3.5 w-3.5 text-emerald-300" />
                <p className="font-bold text-emerald-200">A Tokens</p>
                <p className="text-[9px] text-slate-400">Win Rewards</p>
              </div>
            </div>

            {isLoggedIn ? (
              <div className="mt-3 space-y-2.5 text-xs text-slate-200">
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/85 px-3 py-2 font-mono text-[11px]">
                  <span className="text-emerald-300">
                    <Coins className="mr-1 inline h-3.5 w-3.5 text-amber-400" />
                    {aBalance} A (Reward)
                  </span>
                  <span className="text-cyan-300">{arBalance} AR (Play)</span>
                </div>
                {referralCode && (
                  <div className="flex gap-2">
                    <Button size="sm" onClick={copyLink} className="ax-ff-btn-gold flex-1 border-0 text-xs">
                      <Copy className="h-3.5 w-3.5" /> Copy Link ({referralCode})
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(
                          `Join Squad War Free Fire Tournaments & claim 9 Free AR Tokens! Register via my link: ${referralUrl}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-3.5 space-y-2.5 text-xs text-slate-200">
                <p className="leading-relaxed text-slate-300">
                  Play matches using free <strong className="text-cyan-300">AR Tokens</strong> and win tournament <strong className="text-emerald-300">A Token</strong> rewards!
                </p>
                <motion.div whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.98 }}>
                  <Button size="sm" asChild className="ax-ff-btn-gold w-full border-0 text-xs">
                    <Link href="/register" onClick={() => setOpen(false)}>
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Claim 9 Free AR Tokens Now</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </motion.div>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
