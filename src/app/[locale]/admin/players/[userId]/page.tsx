/**
 * File: src/app/[locale]/admin/players/[userId]/page.tsx
 * Purpose: Next.js Server Page component rendering route /[locale]/admin/players/[userId].
 * Exports: dynamic, AdminPlayerDetailPage.
 * Key internal imports: @/i18n/navigation, @/lib/supabase/server, @/lib/supabase/admin, @/features/auth...
 * Security: getAuthSessionContext.
 * Scope: Rendered inside [locale] layout with dynamic per-request SSR.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getAuthSessionContext } from '@/features/auth/session';
import { inspectAdminPlayerProfile } from '@/features/admin/player-inspect';
import { AdminPlayerManager } from '@/components/admin/player-manager';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export const dynamic = 'force-dynamic';

export default async function AdminPlayerDetailPage({
  params,
}: {
  params: Promise<{ locale: string; userId: string }>;
}) {
  const [{ locale, userId }, session, serverClient] = await Promise.all([
    params,
    getAuthSessionContext(),
    createServerSupabaseClient(),
  ]);

  if (!session.roles.includes('super_admin')) {
    redirect(`/${locale}/admin?restricted=staff`);
  }

  const serviceClient = createServiceRoleSupabaseClient();
  const db = serviceClient ?? serverClient;

  if (!db) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Player Profile Unavailable</CardTitle>
          <CardDescription>Database connection is not configured.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/players">
              <ArrowLeft className="h-4 w-4" /> Back to Players
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const result = await inspectAdminPlayerProfile({
    db,
    serviceDb: serviceClient,
    userId,
  });

  if (!result.ok) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Player Not Found</CardTitle>
          <CardDescription>{result.error}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button size="sm" variant="outline" asChild>
            <Link href="/admin/players">
              <ArrowLeft className="h-4 w-4" /> Back to Players
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <AdminPlayerManager
      initialInspectedUser={result.data}
      isSuperAdmin={session.roles.includes('super_admin')}
    />
  );
}
