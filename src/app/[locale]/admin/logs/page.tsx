/**
 * File: src/app/[locale]/admin/logs/page.tsx
 * Kya Kam Hai (Job): Next.js Server page rendering view & SEO metadata for /[locale]/admin/logs.
 * Controls Features: UPI QR top-up / withdrawal processing & proof flow.
 * Key UI Sections: Administrator Audit Logs.
 * Exports: dynamic, AdminLogsPage.
 * Tables: admin_activity_logs.
 * Runtime Scope: Server/Edge Runtime | Squad War Platform.
 */

import { redirect } from 'next/navigation';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getDatabaseStorageTelemetry, getLastRetentionSummary } from '@/lib/cache/retention';
import {
  getCloudflareEdgeConfig,
  listCloudflareSecurityEvents,
} from '@/lib/cloudflare/edge-client';
import { CacheCleanupCard } from '@/components/admin/cache-cleanup-card';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export const dynamic = 'force-dynamic';

export default async function AdminLogsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const [{ locale }, session] = await Promise.all([params, getAuthSessionContext()]);
  if (!session.roles.includes('super_admin')) {
    redirect(`/${locale}/admin?restricted=staff`);
  }
  const edgeCfg = getCloudflareEdgeConfig();
  const db = createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());
  const [{ data: logs }, retentionSummary, storageTelemetry, d1SecurityEvents] = await Promise.all([
    db
      ? db
          .from('admin_activity_logs')
          .select('id, action, target_type, target_id, reason, created_at, profiles(username)')
          .order('created_at', { ascending: false })
          .limit(40)
      : Promise.resolve({ data: [] }),
    getLastRetentionSummary(),
    getDatabaseStorageTelemetry(),
    listCloudflareSecurityEvents(25),
  ]);

  return (
    <div className="space-y-6">
      <CacheCleanupCard initialSummary={retentionSummary} initialTelemetry={storageTelemetry} />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Cloudflare D1 Edge Database &amp; Security Events</CardTitle>
          <Badge variant={edgeCfg.configured ? 'success' : 'warning'}>
            {edgeCfg.configured ? 'D1 Worker Connected' : 'D1 Standby (Supabase Fallback)'}
          </Badge>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <p className="font-semibold text-white">Supabase (Primary Permanent DB)</p>
              <p className="mt-1 text-slate-400">
                Users, Profiles, Teams, Tournaments, Matches, Registrations, Wallets, Ledger, Topups, Withdrawals, Referrals, Chat &amp; Notifications.
              </p>
            </div>
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <p className="font-semibold text-white">Cloudflare D1 (Edge Temp &amp; Derived DB)</p>
              <p className="mt-1 text-slate-400">
                Rate limits, Public tournament cache, Leaderboard cache, Website settings cache, Security events &amp; Temp sessions.
              </p>
            </div>
          </div>

          {d1SecurityEvents.length === 0 ? (
            <p className="text-slate-400">
              {edgeCfg.configured
                ? 'No recent D1 edge security events recorded.'
                : 'Deploy workers/squadwar-edge (D1 + Worker) and set CLOUDFLARE_EDGE_WORKER_URL + CLOUDFLARE_EDGE_API_SECRET to stream D1 security events.'}
            </p>
          ) : (
            <div className="space-y-2">
              {d1SecurityEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-2.5"
                >
                  <div>
                    <span className="font-semibold text-amber-300">{ev.event_type}</span>{' '}
                    {ev.path && <span className="text-cyan-300">{ev.path}</span>}
                  </div>
                  <div className="flex items-center gap-2 text-slate-400">
                    {ev.country && <Badge variant="muted">{ev.country}</Badge>}
                    <span>{new Date(ev.created_at).toLocaleString()}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Administrator Audit Logs</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {(logs ?? []).length === 0 ? (
            <p className="text-sm text-slate-400">No audit events recorded yet.</p>
          ) : (
            (logs ?? []).map((log) => {
              const admin = Array.isArray(log.profiles) ? log.profiles[0] : log.profiles;
              return (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs"
                >
                  <div>
                    <span className="font-semibold text-white">{log.action}</span>{' '}
                    <span className="text-cyan-300">
                      ({log.target_type}: {log.target_id})
                    </span>
                    {log.reason && <p className="text-slate-400">Reason: {log.reason}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="muted">@{admin?.username ?? 'system'}</Badge>
                    <span className="text-slate-500">{new Date(log.created_at).toLocaleString()}</span>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
