/**
 * File: src/app/[locale]/contact/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/contact.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: revalidate, generateMetadata, ContactPage.
 * Schemas: ContactPage, Organization, BreadcrumbList, ListItem.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Mail, ShieldAlert, Clock, ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';

export const revalidate = 600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const isHi = locale === 'hi';
  return buildPageMetadata({
    locale,
    pathname: '/contact',
    title: isHi
      ? 'खिलाड़ी सहायता और शिकायत निवारण डेस्क'
      : 'Player Support & Grievance Redressal Desk',
    description: isHi
      ? 'Squad War खिलाड़ी सहायता ईमेल, मैच विवाद समाधान और शिकायत अधिकारी संपर्क विवरण प्राप्त करें।'
      : 'Reach Squad War official player support, match dispute resolution channels, and Grievance Officer redressal contacts with 24h SLA.',
  });
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tNav = await getTranslations('nav');
  const settings = await getPublishedSiteSettings(false);
  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <JsonLd
        data={[
          {
            '@context': 'https://schema.org',
            '@type': 'ContactPage',
            name: tNav('contact'),
            url: `${siteUrl}/${locale}/contact`,
            mainEntity: {
              '@type': 'Organization',
              name: settings.site_name || 'Squad War',
              email: settings.contact_config.supportEmail,
            },
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${siteUrl}/${locale}` },
              { '@type': 'ListItem', position: 2, name: tNav('contact'), item: `${siteUrl}/${locale}/contact` },
            ],
          },
        ]}
      />
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-400">
        <Link href="/" className="hover:text-cyan-300">
          {tNav('home')}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
        <span className="font-medium text-slate-200">{tNav('contact')}</span>
      </nav>
      <div>
        <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">{tNav('contact')}</h1>
        <p className="mt-2 text-sm text-slate-400">
          Support &amp; grievance channels.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5 text-cyan-400" />
              <span>General Support</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-slate-300">
            <p>Email: <strong className="text-white">{settings.contact_config.supportEmail}</strong></p>
            <p className="flex items-center gap-2 text-xs text-slate-400">
              <Clock className="h-4 w-4 text-cyan-400" />
              Response SLA: {settings.contact_config.responseHours}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-violet-400" />
              <span>Grievance Officer</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-slate-300">
            <p>Desk: <strong className="text-white">{settings.contact_config.grievanceOfficer}</strong></p>
            <p>Email: <strong className="text-white">{settings.contact_config.grievanceEmail}</strong></p>
            <p className="text-xs text-slate-400">
              File match disputes inside Dashboard Support.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-[#0D1322]/70 p-4 text-xs text-slate-300">
        <span className="font-semibold text-white">Helpful Resources:</span>
        <Link href="/tournaments" className="text-cyan-300 hover:underline">
          Active Tournaments
        </Link>
        <span>•</span>
        <Link href="/rules" className="text-cyan-300 hover:underline">
          Fair Play Rules &amp; Refunds
        </Link>
        <span>•</span>
        <Link href="/faq" className="text-cyan-300 hover:underline">
          Player FAQs
        </Link>
        <span>•</span>
        <Link href="/licenses" className="text-cyan-300 hover:underline">
          Licenses &amp; Security
        </Link>
      </div>
    </div>
  );
}
