import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import {
  ShieldCheck,
  Coins,
  Lock,
  AlertCircle,
  KeyRound,
  Ban,
  Users,
  RefreshCcw,
  Sparkles,
  Trophy,
  ChevronRight,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isHi = locale === 'hi';
  return buildPageMetadata({
    locale,
    pathname: '/rules',
    title: isHi
      ? 'नियम, गोपनीयता और टोकन रिफंड नीति'
      : 'Fair Play Rules, Token Economy & Privacy',
    description: isHi
      ? 'फ्री फायर कस्टम लॉबी फेयर-प्ले नियम, डुअल-टोकन इकोनॉमी, रिफंड नीति और डेटा सुरक्षा विवरण पढ़ें।'
      : 'Read Squad War Free Fire fair-play lobby rules, Dual-Token (A & AR) policy, automatic match refund terms, and player data privacy standards.',
  });
}

const FAIR_PLAY_RULES = [
  {
    num: '01',
    title: 'Verified Free Fire UID Required',
    body: 'Register using your authentic Free Fire UID and in-game nickname. Squad War never asks for your Free Fire account password.',
    icon: ShieldCheck,
    tone: 'text-cyan-300 border-cyan-400/25 bg-cyan-500/10',
  },
  {
    num: '02',
    title: 'One Roster Per Tournament',
    body: 'A player may join only one slot or team per tournament. Multi-team entry or account sharing leads to immediate disqualification.',
    icon: Users,
    tone: 'text-amber-300 border-amber-400/25 bg-amber-500/10',
  },
  {
    num: '03',
    title: 'Room Credentials Stay Private',
    body: 'Custom Room ID and Password are strictly for approved players. Sharing room details publicly triggers an instant suspension.',
    icon: KeyRound,
    tone: 'text-emerald-300 border-emerald-400/25 bg-emerald-500/10',
  },
  {
    num: '04',
    title: 'Zero Cheats, Scripts or Teaming',
    body: 'Hacks, third-party scripts, unauthorized emulators, or cross-team collusion result in a permanent account ban and forfeited rewards.',
    icon: Ban,
    tone: 'text-rose-300 border-rose-400/25 bg-rose-500/10',
  },
];

export default async function RulesAndLegalPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const tNav = await getTranslations('nav');
  const tLegal = await getTranslations('legal');
  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${locale}` },
            { '@type': 'ListItem', position: 2, name: tNav('rules'), item: `${siteUrl}/${locale}/rules` },
          ],
        }}
      />

      {/* Hero Header */}
      <section className="relative overflow-hidden rounded-2xl border border-amber-400/25 bg-[radial-gradient(ellipse_at_top_left,rgba(245,158,11,0.14),transparent_48%),radial-gradient(ellipse_at_bottom_right,rgba(34,211,238,0.10),transparent_52%),linear-gradient(180deg,rgba(15,21,36,0.98)_0%,rgba(8,12,22,0.98)_100%)] p-6 shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)] sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <Badge variant="warning" className="gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>FAIR PLAY &amp; ARENA POLICY</span>
            </Badge>
            <h1 className="font-display text-3xl font-black tracking-tight text-white sm:text-4xl">
              {tNav('rules')} &amp; Token Guidelines
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Clear rules for Free Fire custom rooms, A &amp; AR Token usage, instant match refunds, and player account protection.
            </p>
            <div className="flex flex-wrap gap-2 pt-1 text-xs">
              <a href="#fair-play" className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white">
                Fair Play
              </a>
              <a href="#terms" className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white">
                A &amp; AR Tokens
              </a>
              <a href="#refunds" className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white">
                Refunds
              </a>
              <a href="#privacy" className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-semibold text-slate-200 transition hover:border-amber-400/50 hover:text-white">
                Privacy
              </a>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2.5">
            <Button size="sm" className="ax-ff-btn-gold border-0" asChild>
              <Link href="/tournaments">
                <Trophy className="h-4 w-4" />
                <span>Browse Lobbies</span>
                <ChevronRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <Link href="/how-to-join">How to Join</Link>
            </Button>
          </div>
        </div>
      </section>

      {/* Fair Play Rules Grid */}
      <section id="fair-play" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-display text-xl font-bold text-white">
            <ShieldCheck className="h-5 w-5 text-cyan-400" />
            <span>Custom Lobby Fair-Play Rules</span>
          </h2>
          <span className="text-xs font-medium text-slate-400">Applies to all 1v1, 2v2, 4v4 &amp; 48P BR lobbies</span>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {FAIR_PLAY_RULES.map((rule) => {
            const Icon = rule.icon;
            return (
              <Card key={rule.num} className="border-white/10 bg-[#0B101C]/90 transition hover:border-amber-400/35">
                <CardContent className="flex gap-3.5 p-5">
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${rule.tone}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-amber-400">{rule.num}</span>
                      <h3 className="font-display text-base font-bold text-white">{rule.title}</h3>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">{rule.body}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Dual-Token Economy & Refunds */}
      <section id="terms" className="grid gap-4 lg:grid-cols-2">
        <Card className="border-amber-400/20 bg-[#0B101C]/95">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Coins className="h-5 w-5 text-amber-400" />
              <span>A Tokens &amp; AR Tokens</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs leading-relaxed text-slate-300">
            <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3.5">
              <p className="font-bold text-emerald-300">A Tokens — Withdrawable Match Rewards</p>
              <p className="mt-1 text-slate-200">
                Earned by winning tournaments and kill rewards. A Tokens can be used to enter matches or withdrawn via verified 6-digit OTP payout requests.
              </p>
            </div>
            <div className="rounded-xl border border-cyan-500/25 bg-cyan-500/10 p-3.5">
              <p className="font-bold text-cyan-300">AR Tokens — Play &amp; Add Money Balance</p>
              <p className="mt-1 text-slate-200">
                Added via Wallet Add Money (UPI QR + UTR) or invite-link referral rewards (5% AR, up to 100 AR, for the referrer when a referred signup completes their 1st Add Money deposit). Direct signups start at 0 AR. Win matches to earn withdrawable A Tokens.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card id="refunds" className="border-white/10 bg-[#0B101C]/95">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <RefreshCcw className="h-5 w-5 text-cyan-400" />
              <span>Refunds &amp; Cancellations</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs leading-relaxed text-slate-300">
            <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3.5">
              <p className="font-bold text-white">Pre-Lock Seat Cancellation</p>
              <p className="mt-1 text-slate-300">
                Captains can cancel a registration before the roster lock or match start to receive an automatic refund of the exact A or AR Tokens spent.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-slate-950/70 p-3.5">
              <p className="font-bold text-white">Admin Match Cancellation</p>
              <p className="mt-1 text-slate-300">
                If an admin cancels a match before winner payout, every entered player receives an automatic token refund back to their original A or AR wallet balance.
              </p>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Privacy & Independent Disclaimer */}
      <section className="grid gap-4 lg:grid-cols-2">
        <Card id="privacy" className="border-emerald-500/20 bg-[#0B101C]/95">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Lock className="h-5 w-5 text-emerald-400" />
              <span>Privacy &amp; Data Security</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs leading-relaxed text-slate-300">
            <p className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>Account authentication and OTP verification run through Supabase Auth with server-enforced row-level security (RLS) on wallets and ledgers.</span>
            </p>
            <p className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span>Room credentials are stored in isolated server tables and revealed only to verified match participants right before start time.</span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-amber-500/20 bg-[#0B101C]/95">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <AlertCircle className="h-5 w-5 text-amber-400" />
              <span>Independent Operator Disclaimer</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs leading-relaxed text-slate-300">
            <p>{tLegal('disclaimer')}</p>
            <p className="text-slate-400">{tLegal('freeVersion')}</p>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
