'use client';

/**
 * File: src/components/dashboard/referral-rewards-panel.tsx
 * Purpose: Player Dashboard interactive client component for wallet, teams, tickets, and profile flows.
 * Exports: ReferralRewardsPanel.
 * APIs: /api/v1/referrals.
 * Client Component ('use client') | Hooks: useState, useEffect, useCallback.
 * Scope: Mounted inside authenticated /[locale]/dashboard/* pages under DashboardChrome.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { Gift, Copy, Share2, CheckCircle2, Coins, Users, Trophy } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface ReferralItem {
  id: string;
  referred_user_id: string;
  total_ar_earned: number;
  created_at: string;
  profiles?: { username?: string | null; game_nickname?: string | null } | Array<{ username?: string | null; game_nickname?: string | null }> | null;
}

interface ReferralSummary {
  referralCode: string | null;
  referredBy: string | null;
  aBalance: number;
  arBalance: number;
  arTotalEarned: number;
  referrals: ReferralItem[];
}

const REFERRAL_CACHE_TTL_MS = 150_000; // 2.5 minutes

export function ReferralRewardsPanel({
  initialReferralCode,
  compact = false,
}: {
  initialReferralCode?: string | null;
  compact?: boolean;
}) {
  const locale = useLocale();
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const cacheKey = `sqw_ref_cache_v1_${initialReferralCode || 'self'}`;

  const loadSummary = useCallback(async () => {
    let usedFreshCache = false;
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { ts?: number; data?: ReferralSummary };
        if (parsed?.data) {
          setSummary(parsed.data);
          setLoading(false);
          if (typeof parsed.ts === 'number' && Date.now() - parsed.ts < REFERRAL_CACHE_TTL_MS) {
            usedFreshCache = true;
          }
        }
      }
    } catch {
      // Ignore storage errors
    }

    if (usedFreshCache) return;

    try {
      const res = await fetch('/api/v1/referrals', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as ReferralSummary;
        setSummary(data);
        try {
          localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data }));
        } catch {
          // Ignore storage quota errors
        }
      }
    } finally {
      setLoading(false);
    }
  }, [cacheKey]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSummary();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadSummary]);

  const code = summary?.referralCode || initialReferralCode || '';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const referralUrl = code ? `${origin}/${locale}/register?ref=${code}` : '';

  return (
    <Card className="overflow-hidden rounded-2xl border border-white/12 bg-[#0D111A] shadow-2xl">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-xl text-white">
            <Gift className="h-5 w-5 text-amber-400" />
            <span className="font-display">Refer &amp; Earn &bull; 5% AR</span>
          </CardTitle>
          <Badge variant="success" className="gap-1.5 rounded-full border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-emerald-300">
            <Users className="h-3.5 w-3.5" />
            Max 100 AR / Friend
          </Badge>
        </div>
        <CardDescription className="text-slate-300">
          Share your link &mdash; earn <strong className="text-cyan-300">5% AR</strong> (up to{' '}
          <strong className="text-cyan-300">100 AR</strong>) on your friend&apos;s{' '}
          <strong className="text-amber-300">1st deposit</strong>.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-[#090D16] p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">AR Reward Balance</p>
            <p className="mt-1.5 flex items-center gap-2 font-display text-2xl font-black text-white tabular-nums">
              <Coins className="h-4 w-4 text-amber-400" />
              <span>{loading ? '...' : summary?.arBalance ?? 0} AR</span>
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#090D16] p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Lifetime AR Earned</p>
            <p className="mt-1.5 flex items-center gap-2 font-display text-2xl font-black text-white tabular-nums">
              <Trophy className="h-4 w-4 text-amber-400" />
              <span>{loading ? '...' : summary?.arTotalEarned ?? 0} AR</span>
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#090D16] p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Friends Invited</p>
            <p className="mt-1.5 flex items-center gap-2 font-display text-2xl font-black text-white tabular-nums">
              <Users className="h-4 w-4 text-emerald-400" />
              <span>{loading ? '...' : summary?.referrals.length ?? 0}</span>
            </p>
          </div>
        </div>

        {code && (
          <div className="space-y-2.5 rounded-xl border border-amber-400/35 bg-gradient-to-br from-[#1C160E]/90 via-[#12121A] to-[#0A0E18] p-4">
            <p className="text-xs font-medium text-slate-300">
              Your Unique Referral Link
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                readOnly
                value={referralUrl}
                className="h-10 min-w-[220px] flex-1 rounded-xl border-white/12 bg-[#070B14] font-mono text-xs text-slate-200"
              />
              <Button
                type="button"
                size="sm"
                className="h-10 rounded-xl border-0 bg-amber-400 px-4 text-xs font-bold text-slate-950 shadow-[0_6px_18px_-6px_rgba(245,158,11,0.5)] hover:bg-amber-300"
                onClick={() => {
                  navigator.clipboard.writeText(referralUrl);
                  toast.success('Invite link copied!');
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy Link
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-10 rounded-xl border-white/15 bg-[#090D16] px-4 text-xs text-slate-100 hover:bg-white/[0.06]"
                asChild
              >
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Join Squad War Free Fire Custom Tournaments! Register with my referral link: ${referralUrl}`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Share2 className="h-3.5 w-3.5" /> WhatsApp
                </a>
              </Button>
            </div>
          </div>
        )}

        {summary?.referredBy && (
          <p className="flex items-center gap-1.5 text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Your account joined via an invite link.</span>
          </p>
        )}

        {!compact && summary && summary.referrals.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#090D16] p-3.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Invited Players</p>
            <div className="max-h-40 divide-y divide-white/5 overflow-y-auto text-xs">
              {summary.referrals.map((r) => {
                const profileObj = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
                const displayName = profileObj?.game_nickname || profileObj?.username || 'Squad Player';
                return (
                  <div key={r.id} className="flex items-center justify-between py-2">
                    <span className="font-medium text-slate-200">{displayName}</span>
                    <span className="font-mono font-bold text-cyan-300">
                      {r.total_ar_earned > 0 ? `+${r.total_ar_earned} AR earned` : 'Pending 1st Deposit'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
