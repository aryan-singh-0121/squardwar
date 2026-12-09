import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Mail, ShieldAlert, Clock } from 'lucide-react';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { buildPageMetadata, getSiteUrl } from '@/lib/seo/metadata';
import { JsonLd } from '@/components/seo/json-ld';

export const dynamic = 'force-dynamic';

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
  const tNav = await getTranslations('nav');
  const settings = await getPublishedSiteSettings(false);
  const siteUrl = getSiteUrl();

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'ContactPage',
          name: tNav('contact'),
          url: `${siteUrl}/${locale}/contact`,
          mainEntity: {
            '@type': 'Organization',
            name: settings.site_name || 'Squad War',
            email: settings.contact_config.supportEmail,
          },
        }}
      />
      <div>
        <h1 className="font-display text-3xl font-bold text-white sm:text-4xl">{tNav('contact')}</h1>
        <p className="mt-2 text-sm text-slate-400">
          Official support and grievance redressal channels for ArenaX players.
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
              For match score disputes, please submit evidence directly through your Player Dashboard Dispute Center.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
