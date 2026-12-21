/**
 * File: src/app/[locale]/maintenance/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/maintenance.
 * Exports: dynamic, generateMetadata, MaintenancePage.
 * Key internal imports: @/features/website-editor/service, @/components/layout/maintenance-screen, @/li...
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
