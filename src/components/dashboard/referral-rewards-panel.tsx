'use client';

import { useCallback, useEffect, useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { Gift, Copy, Share2, CheckCircle2, Coins, Users, Sparkles } from 'lucide-react';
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
  welcomeBonusClaimed: boolean;
  referrals: ReferralItem[];
}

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
  const [friendCode, setFriendCode] = useState('');
  const [claiming, setClaiming] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/referrals', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as ReferralSummary;
        setSummary(data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const code = summary?.referralCode || initialReferralCode || '';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const referralUrl = code ? `${origin}/${locale}/register?ref=${code}` : '';

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = friendCode.trim().toUpperCase();
    if (!cleaned) {
      toast.error('Enter your friend referral code first.');
      return;
    }
    setClaiming(true);
    try {
      const res = await fetch('/api/v1/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ referralCode: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not apply referral code.');
        return;
      }
      toast.success('Referral & welcome reward synced to your wallet!');
      setFriendCode('');
      await loadSummary();
    } finally {
      setClaiming(false);
    }
  };

  return (
    <Card className="ax-ff-frame border-cyan-500/35">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-xl text-cyan-300">
            <Gift className="h-5 w-5 text-amber-400" />
            <span>Refer &amp; Earn Rewards (+9 AR &amp; 5% Win Share)</span>
          </CardTitle>
          <Badge variant={summary?.welcomeBonusClaimed ? 'success' : 'warning'} className="gap-1">
            <Sparkles className="h-3 w-3" />
            {summary?.welcomeBonusClaimed ? '+9 AR Welcome Claimed' : 'Welcome Gift Ready'}
          </Badge>
        </div>
        <CardDescription className="text-slate-300">
          Share your invite code with friends. New players receive <strong className="text-amber-300">9 Free AR Tokens</strong> on join, you earn{' '}
          <strong className="text-cyan-300">+9 AR Tokens</strong> per signup plus <strong className="text-cyan-300">5% AR Tokens</strong> on their wins!
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-slate-950/80 p-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">AR Reward Balance</p>
            <p className="mt-1 flex items-center gap-1.5 font-display text-2xl font-black text-cyan-300">
              <Coins className="h-4 w-4 text-amber-400" />
              <span>{loading ? '...' : summary?.arBalance ?? 0} AR</span>
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/80 p-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Lifetime AR Earned</p>
            <p className="mt-1 font-display text-2xl font-black text-amber-300">
              {loading ? '...' : summary?.arTotalEarned ?? 0} AR
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-slate-950/80 p-3">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Friends Invited</p>
            <p className="mt-1 flex items-center gap-1.5 font-display text-2xl font-black text-emerald-300">
              <Users className="h-4 w-4" />
              <span>{loading ? '...' : summary?.referrals.length ?? 0}</span>
            </p>
          </div>
        </div>

        {code && (
          <div className="space-y-2 rounded-xl border border-amber-400/25 bg-amber-500/5 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-300">
                Your Referral Code: <strong className="font-mono text-sm text-amber-300">{code}</strong>
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(code);
                  toast.success('Referral code copied!');
                }}
                className="cursor-pointer font-semibold text-cyan-300 hover:underline"
              >
                Copy Code
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input readOnly value={referralUrl} className="min-w-[220px] flex-1 font-mono text-xs" />
              <Button
                type="button"
                size="sm"
                className="ax-ff-btn-gold border-0"
                onClick={() => {
                  navigator.clipboard.writeText(referralUrl);
                  toast.success('Invite link copied!');
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy Link
              </Button>
              <Button type="button" size="sm" variant="outline" asChild>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `Join Squad War Free Fire Custom Tournaments & claim 9 Free AR Tokens! Sign up here: ${referralUrl}`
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

        {!summary?.referredBy ? (
          <form onSubmit={handleApplyReferral} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-slate-950/60 p-3">
            <Input
              value={friendCode}
              onChange={(e) => setFriendCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
              placeholder="Enter friend referral code (e.g. SQUAD9)"
              className="min-w-[210px] flex-1 font-mono text-xs uppercase"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={claiming || !friendCode.trim()}>
              {claiming ? 'Applying...' : 'Claim Friend Code'}
            </Button>
          </form>
        ) : (
          <p className="flex items-center gap-1.5 text-xs text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Referral bonus linkage is active on your account.</span>
          </p>
        )}

        {!compact && summary && summary.referrals.length > 0 && (
          <div className="space-y-1.5 rounded-xl border border-white/10 bg-slate-950/70 p-3">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Invited Players</p>
            <div className="max-h-40 divide-y divide-white/5 overflow-y-auto text-xs">
              {summary.referrals.map((r) => {
                const prof = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
                const label = prof?.game_nickname || prof?.username || r.referred_user_id.slice(0, 8);
                return (
                  <div key={r.id} className="flex items-center justify-between py-1.5">
                    <span className="font-medium text-slate-200">{label}</span>
                    <span className="font-mono font-bold text-cyan-300">+{r.total_ar_earned} AR earned</span>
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
