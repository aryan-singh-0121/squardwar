'use client';

/**
 * File: src/components/admin/cache-cleanup-card.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: CacheCleanupCard.
 * APIs: /api/v1/cron/cache-cleanup.
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Database, HardDrive, RefreshCw, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import type { DatabaseStorageTelemetry, RetentionRunSummary } from '@/lib/cache/retention';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function CacheCleanupCard({
  initialSummary,
  initialTelemetry,
}: {
  initialSummary: RetentionRunSummary | null;
  initialTelemetry?: DatabaseStorageTelemetry | null;
}) {
  const router = useRouter();
  const [summary, setSummary] = useState<RetentionRunSummary | null>(initialSummary);
  const [telemetry, setTelemetry] = useState<DatabaseStorageTelemetry | null>(
    initialTelemetry ?? initialSummary?.storageTelemetry ?? null
  );
  const [busy, setBusy] = useState(false);

  const runCleanupNow = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/cron/cache-cleanup', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Storage & cache maintenance failed');
        return;
      }

      // Also purge non-auth browser caches when operator clicks clear
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const keys = await window.caches.keys();
          await Promise.all(keys.map((k) => window.caches.delete(k)));
          localStorage.setItem('squadwar_cache_epoch_v1', String(Date.now()));
        } catch {
          // Ignore browser CacheStorage failures
        }
      }

      setSummary(data.summary);
      if (data.summary?.storageTelemetry) {
        setTelemetry(data.summary.storageTelemetry);
      }
      toast.success('Database storage cleanup, cache purge & ledger reconciliation completed!');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const recon = summary?.reconciliation;

  return (
    <div className="space-y-4">
      <Card className="border-cyan-500/30 bg-slate-950/80">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg text-cyan-300">
              <RefreshCw className="h-5 w-5" /> 10-Day Cache, Bloat Pruning &amp; Ledger Reconciliation
            </CardTitle>
            <CardDescription className="mt-1">
              Purges expired rate limits, login locks, &gt;10d read notifications, and &gt;30d unmatched logs to protect your 5 GB database quota while preserving all financial ledgers.
            </CardDescription>
          </div>
          <Button size="sm" variant="secondary" disabled={busy} onClick={runCleanupNow}>
            <Trash2 className="h-3.5 w-3.5 text-cyan-300" />
            {busy ? 'Running Maintenance...' : 'Run Storage & Ledger Check'}
          </Button>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 text-xs">
          <Badge variant="success">
            <ShieldCheck className="mr-1 h-3 w-3" /> Financial Ledgers Preserved
          </Badge>
          <Badge variant="default">Policy: 10d Bloat + Daily Reconciliation</Badge>
          {recon && (
            <Badge variant={recon.mismatch_count === 0 ? 'success' : 'danger'}>
              {recon.mismatch_count === 0 ? (
                <>
                  <CheckCircle2 className="mr-1 h-3 w-3" /> Ledger Sync: 0 Mismatches ({recon.checked_wallets} wallets)
                </>
              ) : (
                <>
                  <ShieldAlert className="mr-1 h-3 w-3" /> {recon.mismatch_count} Mismatch Alert(s)!
                </>
              )}
            </Badge>
          )}
          {summary ? (
            <span className="text-slate-300">
              Last Run: <strong>{new Date(summary.ranAt).toLocaleString()}</strong> • Read Alerts Purged:{' '}
              <strong className="text-white">{summary.deletedReadNotifications}</strong>
            </span>
          ) : (
            <span className="text-slate-400">Scheduled daily via Vercel Cron + manual trigger above.</span>
          )}
        </CardContent>
      </Card>

      {telemetry && (
        <Card className="border-amber-400/30 bg-slate-950/80">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base text-amber-300">
                <HardDrive className="h-4 w-4" /> Postgres 5 GB Storage Telemetry
              </CardTitle>
              <Badge variant={telemetry.percent_used > 80 ? 'danger' : 'success'}>
                {telemetry.db_pretty} / {telemetry.quota_pretty} ({telemetry.percent_used}% used • {telemetry.remaining_pretty} free)
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div
                className={`h-full rounded-full transition-all ${
                  telemetry.percent_used > 80
                    ? 'bg-rose-500'
                    : telemetry.percent_used > 50
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.min(100, Math.max(1.5, telemetry.percent_used))}%` }}
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {(telemetry.top_tables ?? []).slice(0, 5).map((t) => (
                <div key={t.table_name} className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
                  <p className="flex items-center gap-1 truncate font-mono text-[11px] font-semibold text-white">
                    <Database className="h-3 w-3 shrink-0 text-cyan-400" />
                    <span className="truncate">{t.table_name}</span>
                  </p>
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {t.total_pretty} • {t.live_rows} rows
                  </p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
