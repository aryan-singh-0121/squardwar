import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { ShieldCheck, FileText, Lock, AlertCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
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
      <div>
        <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">{tNav('rules')}</h1>
        <p className="mt-2 text-sm text-slate-400">{tLegal('disclaimer')}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-cyan-400" />
            <span>Fair Play & Free Fire Custom Lobby Rules</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-slate-300">
          <p>1. Players must register with their authentic Free Fire UID and in-game nickname. ArenaX never asks for your Free Fire password.</p>
          <p>2. A player may join only one team per tournament. Multi-team participation or account sharing results in immediate disqualification.</p>
          <p>3. Team lineups lock at the configured roster-lock deadline or upon active registration submission.</p>
          <p>4. Private Room ID and Password are for approved match participants only. Sharing credentials publicly triggers suspension.</p>
          <p>5. Third-party cheats, scripts, emulators (unless explicitly permitted), or teaming result in permanent bans.</p>
        </CardContent>
      </Card>

      <Card id="terms">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-violet-400" />
            <span>Dual-Token Economy &amp; Refund Policy</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-slate-300">
          <p>{tLegal('freeVersion')}</p>
          <p>
            <strong>1. A Tokens (Withdrawable):</strong> Primary tournament tokens (1 A Token = ₹1 target value when INR rails are enabled). Used to join matches and awarded for tournament wins. Eligible for withdrawal starting at 50 A Tokens in multiples of 50 (50, 100, 150, 200...) once real ₹ payouts are enabled.
          </p>
          <p>
            <strong>2. AR Tokens (Play-Only):</strong> Kept separate from A Tokens. Earned from referral win bonuses (5% of referred players&apos; win rewards) and promotions. AR Tokens cannot be withdrawn directly, but can be used to join tournaments—winning a match awards withdrawable A Tokens.
          </p>
          <p>
            <strong>3. Refunds &amp; Cancellations:</strong> Captains may cancel a registration before roster lock to receive an automatic refund of the exact A or AR Tokens spent. If an admin cancels a match, verified token entries are refunded once to the original token balance.
          </p>
        </CardContent>
      </Card>

      <Card id="privacy">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-emerald-400" />
            <span>Privacy & Data Security</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm leading-relaxed text-slate-300">
          <p>Authentication credentials (email and mobile numbers) are managed exclusively through Supabase Auth.</p>
          <p>Private room secrets are stored in an isolated database schema and dispute screenshot evidence is stored in private storage accessible only to authorized team members and administrators.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-amber-400" />
            <span>Independent Operator Disclaimer</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-300">
          {tLegal('disclaimer')}
        </CardContent>
      </Card>
    </div>
  );
}
