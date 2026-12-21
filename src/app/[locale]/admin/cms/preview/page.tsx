/**
 * File: src/app/[locale]/admin/cms/preview/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/cms/preview.
 * Controls Features: Super-Admin & Staff-Admin RBAC access control.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, AdminCmsPreviewPage.
 * Dependencies: next/navigation, next-intl/server, lucide-react, @/features/auth/session, @/lib/permissions/roles (+5 more).
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Zap } from 'lucide-react';
import { getAuthSessionContext } from '@/features/auth/session';
import { isAnyAdmin } from '@/lib/permissions/roles';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { listPublicTournaments } from '@/features/tournaments/service';
import { pickLocalized } from '@/lib/utilities/cn';
import { HomeTournamentFilter } from '@/components/tournament/home-tournament-filter';
import { LiveBroadcastTicker } from '@/components/animations/tournament-hud';

export const dynamic = 'force-dynamic';

export default async function AdminCmsPreviewPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, session] = await Promise.all([params, getAuthSessionContext()]);
  if (!isAnyAdmin(session.roles)) {
    redirect(`/${locale}/ffadmin`);
  }

  const [settings, allFeatured, tHome] = await Promise.all([
    getPublishedSiteSettings(true),
    listPublicTournaments({ pageSize: 24 }),
    getTranslations('home'),
  ]);

  const hero = settings.homepage_config.hero;
  const activeItems = allFeatured.items.filter(
    (t) => t.status === 'registration_open' || t.status === 'live' || t.status === 'published'
  );
  const ticker = pickLocalized(
    locale,
    settings.homepage_config.tickerTextEn,
    settings.homepage_config.tickerTextHi
  );

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-violet-500/40 bg-violet-500/20 px-4 py-2 text-center text-xs font-semibold text-violet-200">
        <Zap className="mr-1 inline h-3.5 w-3.5" />
        CMS DRAFT PREVIEW MODE (Admin Only)
      </div>
      {settings.homepage_config.showTicker !== false && (
        <LiveBroadcastTicker items={ticker ? [ticker] : []} liveCount={0} />
      )}
      <section className="rounded-2xl border border-white/10 bg-[#080B12] p-8 text-center">
        <p className="mb-2 text-xs font-semibold text-amber-300">
          {pickLocalized(locale, hero.badgeEn, hero.badgeHi)}
        </p>
        <h1 className="font-display text-3xl font-bold text-white">
          {pickLocalized(locale, hero.headingEn, hero.headingHi)}
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-300">
          {pickLocalized(locale, hero.descriptionEn, hero.descriptionHi)}
        </p>
        <p className="mt-4 text-xs text-slate-500">{tHome('sections.topPlayers')}</p>
      </section>
      <HomeTournamentFilter tournaments={activeItems} />
    </div>
  );
}
