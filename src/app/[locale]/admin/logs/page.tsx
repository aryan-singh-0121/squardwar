import { redirect } from 'next/navigation';
import { getAuthSessionContext } from '@/features/auth/session';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleSupabaseClient } from '@/lib/supabase/admin';
import { getDatabaseStorageTelemetry, getLastRetentionSummary } from '@/lib/cache/retention';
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
  const db = createServiceRoleSupabaseClient() ?? (await createServerSupabaseClient());
  const [{ data: logs }, retentionSummary, storageTelemetry] = await Promise.all([
    db
      ? db
          .from('admin_activity_logs')
          .select('id, action, target_type, target_id, reason, created_at, profiles(username)')
          .order('created_at', { ascending: false })
          .limit(40)
      : Promise.resolve({ data: [] }),
    getLastRetentionSummary(),
    getDatabaseStorageTelemetry(),
  ]);

  return (
    <div className="space-y-6">
      <CacheCleanupCard initialSummary={retentionSummary} initialTelemetry={storageTelemetry} />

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
