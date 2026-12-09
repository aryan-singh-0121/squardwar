'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { RefreshCw, Trash2, ShieldCheck } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import type { RetentionRunSummary } from '@/lib/cache/retention';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function CacheCleanupCard({ initialSummary }: { initialSummary: RetentionRunSummary | null }) {
  const router = useRouter();
  const [summary, setSummary] = useState<RetentionRunSummary | null>(initialSummary);
  const [busy, setBusy] = useState(false);

  const runCleanupNow = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/cron/cache-cleanup', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Cache cleanup failed');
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
      toast.success('10-day auto cache cleanup executed & public data tags refreshed!');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-cyan-500/30 bg-slate-950/80">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-lg text-cyan-300">
            <RefreshCw className="h-5 w-5" /> Automatic 10-Day Cache &amp; Transient Data Cleanup
          </CardTitle>
          <CardDescription className="mt-1">
            Stale Service Worker assets, transient UI caches, and read notifications older than 10 days are cleared automatically while financial ledgers and user accounts stay 100% intact.
          </CardDescription>
        </div>
        <Button size="sm" variant="secondary" disabled={busy} onClick={runCleanupNow}>
          <Trash2 className="h-3.5 w-3.5 text-cyan-300" />
          {busy ? 'Clearing...' : 'Run 10-Day Cache Purge Now'}
        </Button>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3 text-xs">
        <Badge variant="success">
          <ShieldCheck className="mr-1 h-3 w-3" /> Financial Ledgers Preserved
        </Badge>
        <Badge variant="default">Policy: 10 Days Auto-Expiry</Badge>
        {summary ? (
          <>
            <span className="text-slate-300">
              Last Auto/Manual Purge: <strong>{new Date(summary.ranAt).toLocaleString()}</strong>
            </span>
            <span className="text-slate-400">
              • Old Read Notifications Cleared: <strong className="text-white">{summary.deletedReadNotifications}</strong>
            </span>
          </>
        ) : (
          <span className="text-slate-400">Ready — runs automatically every 12h + browser SW 10-day expiry.</span>
        )}
      </CardContent>
    </Card>
  );
}
