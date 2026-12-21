'use client';

/**
 * File: src/components/admin/disputes-manager.tsx
 * Kya Kam Hai (Job): Admin Console component (disputes-manager) managing tournament/match/player/finance operations.
 * Controls Features: @/i18n/navigation, @/lib/supabase/client, @/types/database.
 * Additional Controls: @/components/ui/card, @/components/ui/input, @/components/ui/button.
 * Exports: AdminDisputesManager.
 * Tables: dispute-evidence | Endpoints: /api/v1/disputes.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { Scale, Eye } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { createBrowserSupabaseClient } from '@/lib/supabase/client';
import type { ResultDispute } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function AdminDisputesManager({ disputes }: { disputes: ResultDispute[] }) {
  const router = useRouter();
  const [resolutionText, setResolutionText] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const openPrivateEvidence = async (path: string) => {
    const supabase = createBrowserSupabaseClient();
    const { data, error } = await supabase.storage
      .from('dispute-evidence')
      .createSignedUrl(path, 120);
    if (error || !data?.signedUrl) {
      toast.error(error?.message ?? 'Could not generate signed URL');
      return;
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const reviewDispute = async (
    disputeId: string,
    status: 'under_review' | 'accepted' | 'rejected' | 'resolved'
  ) => {
    const resolution = resolutionText[disputeId]?.trim() || `Marked as ${status}`;
    setBusyId(disputeId);
    try {
      const res = await fetch('/api/v1/disputes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dispute_id: disputeId, status, resolution }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Failed to update dispute');
      else {
        toast.success(`Dispute marked ${status}`);
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Scale className="h-5 w-5 text-cyan-400" />
          <span>Result Disputes ({disputes.length})</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {disputes.length === 0 ? (
          <p className="text-sm text-slate-400">No result disputes pending.</p>
        ) : (
          disputes.map((d) => (
            <div key={d.id} className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-white uppercase">{d.category.replace('_', ' ')}</span>
                <div className="flex items-center gap-2">
                  {d.evidence_path && (
                    <Button size="sm" variant="outline" onClick={() => openPrivateEvidence(d.evidence_path!)}>
                      <Eye className="h-3.5 w-3.5" /> View Private Evidence
                    </Button>
                  )}
                  <Badge>{d.status}</Badge>
                </div>
              </div>
              <p className="text-sm text-slate-300">{d.description}</p>
              <div className="flex flex-col gap-3 border-t border-slate-800/80 pt-3 sm:flex-row sm:items-center">
                <Input
                  value={resolutionText[d.id] ?? d.resolution ?? ''}
                  onChange={(e) => setResolutionText((prev) => ({ ...prev, [d.id]: e.target.value }))}
                  placeholder="Resolution notes for the team..."
                  className="h-9 flex-1 text-xs"
                />
                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="h-8 whitespace-nowrap"
                    disabled={busyId === d.id}
                    onClick={() => reviewDispute(d.id, 'under_review')}
                  >
                    Under Review
                  </Button>
                  <Button
                    size="sm"
                    className="h-8 whitespace-nowrap"
                    disabled={busyId === d.id}
                    onClick={() => reviewDispute(d.id, 'accepted')}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-8 whitespace-nowrap"
                    disabled={busyId === d.id}
                    onClick={() => reviewDispute(d.id, 'rejected')}
                  >
                    Reject
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 whitespace-nowrap"
                    disabled={busyId === d.id}
                    onClick={() => reviewDispute(d.id, 'resolved')}
                  >
                    Resolve
                  </Button>
                </div>
              </div>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
