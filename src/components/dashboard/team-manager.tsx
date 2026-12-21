'use client';

/**
 * File: src/components/dashboard/team-manager.tsx
 * Kya Kam Hai (Job): Player Dashboard UI component (team-manager) controlling wallet/profile/teams/tickets/disputes.
 * Controls Features: Validated image upload & R2/Supabase media storage.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TeamManager.
 * Endpoints: /api/v1/teams, /api/v1/teams/members, /api/v1/registrations.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { useLocale } from 'next-intl';
import { toast } from 'sonner';
import { Users, UserPlus, Trash2, CheckCircle2, Lock, Upload, Wallet } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import { pickLocalized, teamSizeForMode } from '@/lib/utilities/cn';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface OpenTournamentOption {
  id: string;
  title_en: string;
  title_hi: string;
  mode: 'solo' | 'duo' | 'squad' | 'custom';
  custom_team_size?: number;
  entry_fee?: number;
  payment_qr_url?: string | null;
  status: string;
}

interface TeamRow {
  id: string;
  tournament_id: string;
  team_name: string;
  team_tag: string;
  captain_id: string;
  logo_url: string | null;
  roster_unlocked_by_admin: boolean;
  tournaments: {
    id: string;
    title_en: string;
    title_hi: string;
    mode: 'solo' | 'duo' | 'squad' | 'custom';
    custom_team_size?: number;
    entry_fee?: number;
    payment_qr_url?: string | null;
    status: string;
    roster_lock_at: string | null;
    registration_end: string;
  } | null;
  team_members: Array<{
    id: string;
    user_id: string;
    role: string;
    freefire_uid_snapshot: string;
    game_nickname_snapshot: string;
    profiles: { username: string; full_name: string } | null;
  }>;
  registrations: Array<{ id: string; status: string; rejection_reason: string | null }>;
}

export function TeamManager({
  userId,
  openTournaments,
  teams,
  defaultTournamentId,
}: {
  userId: string;
  openTournaments: OpenTournamentOption[];
  teams: TeamRow[];
  defaultTournamentId?: string;
}) {
  const locale = useLocale();
  const router = useRouter();

  const [selectedTournamentId, setSelectedTournamentId] = useState(
    defaultTournamentId || openTournaments[0]?.id || ''
  );
  const [teamName, setTeamName] = useState('');
  const [teamTag, setTeamTag] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [memberInput, setMemberInput] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Logo must be under 2 MB.');
      return;
    }
    const { data, error } = await uploadSecureImage({ bucket: 'team-logos', file });
    if (error || !data) {
      toast.error(error || 'Logo upload failed');
      return;
    }
    setLogoUrl(data.publicUrl);
    toast.success('Team logo verified & uploaded');
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTournamentId) {
      toast.error('Select an open tournament first.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: selectedTournamentId,
          teamName,
          teamTag,
          logoUrl: logoUrl || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Unable to create team');
        return;
      }
      setTeamName('');
      setTeamTag('');
      setLogoUrl('');
      toast.success('Team created with you as captain.');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (teamId: string, tournamentId: string) => {
    const term = memberInput[teamId]?.trim();
    if (!term) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/teams/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ teamId, tournamentId, memberUsernameOrUid: term }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not add teammate');
        return;
      }
      setMemberInput((prev) => ({ ...prev, [teamId]: '' }));
      toast.success('Teammate added to lineup');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/teams/members?memberId=${encodeURIComponent(memberId)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Unable to remove member');
      else {
        toast.success('Member removed');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitRegistration = async (tournamentId: string, teamId: string, entryFee: number) => {
    if (entryFee > 0) {
      toast.info('Paid tournaments deduct Tokens directly from Wallet on the tournament page.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/registrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId,
          teamId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Registration failed');
        return;
      }
      toast.success('Registration submitted! Ticket will be issued upon admin approval.');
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
            <Users className="h-5 w-5 text-cyan-400" />
            <span>Create Team</span>
          </CardTitle>
          <CardDescription>
            All teammates need a verified Free Fire UID.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {openTournaments.length === 0 ? (
            <p className="text-sm text-slate-400">No open tournaments right now.</p>
          ) : (
            <form onSubmit={handleCreateTeam} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Tournament</Label>
                <select
                  value={selectedTournamentId}
                  onChange={(e) => setSelectedTournamentId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                >
                  {openTournaments.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {pickLocalized(locale, tr.title_en, tr.title_hi)} ({tr.mode.toUpperCase()} •{' '}
                      {tr.entry_fee ? `₹${tr.entry_fee}` : 'FREE'})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Team Name</Label>
                <Input value={teamName} onChange={(e) => setTeamName(e.target.value)} required placeholder="Team Phoenix" />
              </div>
              <div className="space-y-1.5">
                <Label>Team Tag</Label>
                <Input value={teamTag} onChange={(e) => setTeamTag(e.target.value)} maxLength={8} placeholder="PHX" />
              </div>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 hover:border-cyan-400">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{logoUrl ? 'Logo Ready' : 'Upload Team Logo'}</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleLogoUpload} />
                </label>
                <Button type="submit" disabled={busy}>
                  Create Team
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      <div className="space-y-4">
        {teams.map((team) => {
          const mode = team.tournaments?.mode ?? 'squad';
          const requiredSize = teamSizeForMode(mode, team.tournaments?.custom_team_size ?? 4);
          const entryFee = team.tournaments?.entry_fee ?? 0;
          const reg = team.registrations?.[0];
          const isCaptain = team.captain_id === userId;
          const isRegistered = reg && ['pending', 'approved'].includes(reg.status);
          const deadlinePassed = team.tournaments
            ? new Date() > new Date(team.tournaments.roster_lock_at || team.tournaments.registration_end)
            : false;
          const rosterLocked = !team.roster_unlocked_by_admin && (Boolean(isRegistered) || deadlinePassed);

          return (
            <Card key={team.id}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>
                    {team.team_name} {team.team_tag && <span className="text-cyan-300">[{team.team_tag}]</span>}
                  </CardTitle>
                  <CardDescription>
                    {team.tournaments ? pickLocalized(locale, team.tournaments.title_en, team.tournaments.title_hi) : ''} •{' '}
                    {mode.toUpperCase()} ({team.team_members.length}/{requiredSize}) • Entry:{' '}
                    {entryFee > 0 ? `₹${entryFee}` : 'FREE'}
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  {rosterLocked && (
                    <Badge variant="warning">
                      <Lock className="h-3 w-3" /> Roster Locked
                    </Badge>
                  )}
                  <Badge variant={reg?.status === 'approved' ? 'success' : reg?.status === 'rejected' ? 'danger' : 'default'}>
                    {reg ? reg.status : 'draft_roster'}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="space-y-2">
                  {team.team_members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-sm"
                    >
                      <div>
                        <span className="font-semibold text-white">{m.game_nickname_snapshot}</span>{' '}
                        <span className="text-xs text-slate-400">(@{m.profiles?.username})</span>
                        <p className="text-xs text-cyan-300">UID: {m.freefire_uid_snapshot} • {m.role}</p>
                      </div>
                      {isCaptain && !rosterLocked && m.role !== 'captain' && (
                        <Button variant="ghost" size="sm" onClick={() => handleRemoveMember(m.id)}>
                          <Trash2 className="h-4 w-4 text-rose-400" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>

                {isCaptain && !rosterLocked && team.team_members.length < requiredSize && (
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      value={memberInput[team.id] ?? ''}
                      onChange={(e) => setMemberInput((prev) => ({ ...prev, [team.id]: e.target.value }))}
                      placeholder="Add teammate by ArenaX username or Free Fire UID"
                    />
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => handleAddMember(team.id, team.tournament_id)}
                    >
                      <UserPlus className="h-4 w-4" />
                      <span>Add Member</span>
                    </Button>
                  </div>
                )}

                {isCaptain && !isRegistered && entryFee > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
                    <div className="flex items-center gap-2 font-semibold text-amber-200">
                      <Wallet className="h-4 w-4 text-amber-400" />
                      <span>Entry Fee ({entryFee} Tokens) is paid via Wallet on the Tournament Room page.</span>
                    </div>
                    <Button size="sm" variant="outline" asChild>
                      <Link href="/dashboard/wallet?tab=buy">Add Money in Wallet</Link>
                    </Button>
                  </div>
                )}

                {isCaptain && !isRegistered && entryFee === 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
                    <p className="text-xs text-slate-400">
                      {team.team_members.length === requiredSize
                        ? 'Lineup verified. Ready for atomic slot registration.'
                        : `Add ${requiredSize - team.team_members.length} more player(s) to unlock registration.`}
                    </p>
                    <Button
                      disabled={busy || team.team_members.length !== requiredSize}
                      onClick={() => handleSubmitRegistration(team.tournament_id, team.id, entryFee)}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Submit Tournament Registration</span>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
