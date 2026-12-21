/**
 * File: src/app/[locale]/maintenance/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/maintenance.
 * Controls Features: SEO/SXO canonical metadata, JSON-LD & AI crawler headers.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: dynamic, generateMetadata, MaintenancePage.
 * Dependencies: next, @/features/website-editor/service, @/components/layout/maintenance-screen, @/lib/seo/metadata.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import type { Metadata } from 'next';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { MaintenanceScreen } from '@/components/layout/maintenance-screen';
import { buildPageMetadata } from '@/lib/seo/metadata';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: '/maintenance',
    title: 'Site Under Maintenance',
    description: 'Squad War Arena scheduled maintenance status.',
    noindex: true,
  });
}

export default async function MaintenancePage() {
  const settings = await getPublishedSiteSettings(false);
  return (
    <MaintenanceScreen
      maintenance={settings.homepage_config.maintenance}
      siteName={settings.site_name}
      logoUrl={settings.logo_url}
      supportEmail={settings.contact_config.supportEmail}
      discordUrl={settings.social_config.discord}
    />
  );
}
