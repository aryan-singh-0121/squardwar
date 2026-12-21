/**
 * File: src/app/[locale]/admin/controls/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/admin/controls.
 * Exports: dynamic, AdminControlsPage.
 * DB tables: tournaments.
 * Security: getAuthorizedAdminContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { redirect } from 'next/navigation';
import { getAuthorizedAdminContext } from '@/features/auth/admin-access';
import { getPublishedSiteSettings } from '@/features/website-editor/service';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { SiteMasterControls } from '@/components/admin/site-master-controls';

export const dynamic = 'force-dynamic';

export default async function AdminControlsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, ctx] = await Promise.all([
    params,
    getAuthorizedAdminContext('manage_site_settings'),
  ]);

  if (!ctx.authorized) {
    redirect(`/${locale}/admin?restricted=staff`);
  }

  const db = createServiceRoleSupabaseClient() ?? ctx.client ?? (await createServerSupabaseClient());

  const [siteSettings, { data: tournamentSummaryList }] = await Promise.all([
    getPublishedSiteSettings(true),
    db
      ? db.from('tournaments').select('id, title_en, slug, status').order('created_at', { ascending: false }).limit(15)
      : Promise.resolve({ data: [] }),
  ]);

  return (
    <div className="space-y-5">
      <SiteMasterControls
        initialSettings={siteSettings}
        tournaments={(tournamentSummaryList ?? []) as never[]}
      />
    </div>
  );
}
