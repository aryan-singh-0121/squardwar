'use client';

/**
 * File: src/components/admin/announcements-manager.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: AdminAnnouncementsManager.
 * APIs: /api/v1/admin/announcements.
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { Megaphone } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import type { Announcement, Tournament } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function AdminAnnouncementsManager({
  announcements,
  tournaments,
  teams,
}: {
  announcements: Announcement[];
  tournaments: Array<Pick<Tournament, 'id' | 'title_en'>>;
  teams: Array<{ id: string; team_name: string }>;
}) {
  const router = useRouter();
  const [titleEn, setTitleEn] = useState('');
  const [titleHi, setTitleHi] = useState('');
  const [contentEn, setContentEn] = useState('');
  const [contentHi, setContentHi] = useState('');
  const [targetType, setTargetType] = useState<'global' | 'tournament' | 'team'>('global');
  const [tournamentId, setTournamentId] = useState('');
  const [targetTeamId, setTargetTeamId] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/announcements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title_en: titleEn,
          title_hi: titleHi,
          content_en: contentEn,
          content_hi: contentHi,
          target_type: targetType,
          tournament_id: targetType === 'tournament' && tournamentId ? tournamentId : null,
          target_team_id: targetType === 'team' && targetTeamId ? targetTeamId : null,
          is_published: isPublished,
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Failed to create announcement');
      else {
        setTitleEn('');
        setTitleHi('');
        setContentEn('');
        setContentHi('');
        toast.success('Announcement saved & notifications queued.');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-cyan-400" />
            <span>Create Bilingual Announcement</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Title (English)</Label>
              <Input value={titleEn} onChange={(e) => setTitleEn(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Title (Hindi)</Label>
              <Input value={titleHi} onChange={(e) => setTitleHi(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Content (English)</Label>
              <Textarea value={contentEn} onChange={(e) => setContentEn(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Content (Hindi)</Label>
              <Textarea value={contentHi} onChange={(e) => setContentHi(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Audience Scope</Label>
              <select
                value={targetType}
                onChange={(e) => setTargetType(e.target.value as 'global' | 'tournament' | 'team')}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                <option value="global">Global (All Active Players)</option>
                <option value="tournament">Tournament Participants</option>
                <option value="team">Specific Team</option>
              </select>
            </div>
            {targetType === 'tournament' && (
              <div className="space-y-1.5">
                <Label>Target Tournament</Label>
                <select
                  value={tournamentId}
                  onChange={(e) => setTournamentId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                >
                  <option value="">Select tournament...</option>
                  {tournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title_en}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {targetType === 'team' && (
              <div className="space-y-1.5">
                <Label>Target Team</Label>
                <select
                  value={targetTeamId}
                  onChange={(e) => setTargetTeamId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                >
                  <option value="">Select team...</option>
                  {teams.map((tm) => (
                    <option key={tm.id} value={tm.id}>
                      {tm.team_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex items-center gap-4 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                />
                <span>Publish Immediately & Notify Players</span>
              </label>
              <Button type="submit" disabled={busy}>
                Save Announcement
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Announcements History</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {announcements.map((a) => (
            <div key={a.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-white">{a.title_en}</p>
                <div className="flex gap-2">
                  <Badge variant="purple">{a.target_type}</Badge>
                  <Badge variant={a.is_published ? 'success' : 'muted'}>
                    {a.is_published ? 'Published' : 'Draft'}
                  </Badge>
                </div>
              </div>
              <p className="mt-1 text-xs text-slate-400">{a.content_en}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
