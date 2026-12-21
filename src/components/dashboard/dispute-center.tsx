'use client';

/**
 * File: src/components/dashboard/dispute-center.tsx
 * Purpose: Player Dashboard interactive client component for wallet, teams, tickets, and profile flows.
 * Exports: DisputeCenter.
 * APIs: /api/v1/disputes.
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside authenticated /[locale]/dashboard/* pages under DashboardChrome.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { LifeBuoy, Upload } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import type { ResultDispute } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface MatchOption {
  matchId: string;
  teamId: string;
  label: string;
}

export function DisputeCenter({
  userId,
  matchOptions,
  disputes,
}: {
  userId: string;
  matchOptions: MatchOption[];
  disputes: ResultDispute[];
}) {
  const router = useRouter();
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [category, setCategory] = useState('score_mismatch');
  const [description, setDescription] = useState('');
  const [evidencePath, setEvidencePath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleEvidenceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Screenshot must be under 5 MB.');
      return;
    }
    const { data, error } = await uploadSecureImage({ bucket: 'dispute-evidence', file });
    if (error || !data) {
      toast.error(error || 'Evidence upload failed');
      return;
    }
    setEvidencePath(data.path);
    toast.success('Private screenshot evidence verified & uploaded.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const option = matchOptions[selectedIdx];
    if (!option) {
      toast.error('You must be assigned to a match to file a result dispute.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/disputes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          match_id: option.matchId,
          team_id: option.teamId,
          category,
          description,
          evidence_path: evidencePath,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not submit dispute');
        return;
      }
      setDescription('');
      setEvidencePath(null);
      toast.success('Dispute submitted for moderator review.');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LifeBuoy className="h-5 w-5 text-cyan-400" />
            <span>Submit Result Dispute</span>
          </CardTitle>
          <CardDescription>
            Screenshots are stored privately for moderator review.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {matchOptions.length === 0 ? (
            <p className="text-sm text-slate-400">
              No played matches found to dispute.
            </p>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Match & Team</Label>
                  <select
                    value={selectedIdx}
                    onChange={(e) => setSelectedIdx(Number(e.target.value))}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                  >
                    {matchOptions.map((opt, idx) => (
                      <option key={`${opt.matchId}-${opt.teamId}`} value={idx}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Category</Label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                  >
                    <option value="score_mismatch">Score Mismatch</option>
                    <option value="wrong_placement">Wrong Placement</option>
                    <option value="wrong_kills">Wrong Kills Count</option>
                    <option value="rule_violation">Rule Violation</option>
                    <option value="technical_issue">Technical Issue</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Description</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                  minLength={10}
                  placeholder="Provide match timestamp, kill count, and details..."
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-cyan-400">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{evidencePath ? 'Private Evidence Attached' : 'Upload Screenshot Evidence'}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleEvidenceUpload} />
                </label>
                <Button type="submit" disabled={busy}>
                  Submit Dispute
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your Disputes</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {disputes.length === 0 ? (
            <p className="text-sm text-slate-400">No disputes filed.</p>
          ) : (
            disputes.map((d) => (
              <div key={d.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white uppercase">{d.category.replace('_', ' ')}</span>
                  <Badge>{d.status}</Badge>
                </div>
                <p className="mt-2 text-sm text-slate-300">{d.description}</p>
                {d.resolution && (
                  <p className="mt-2 text-xs text-cyan-300">Resolution: {d.resolution}</p>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
