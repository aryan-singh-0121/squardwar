'use client';

/**
 * File: src/components/admin/results-manager.tsx
 * Purpose: Admin Console interactive client UI module for tournament, player, or treasury operations.
 * Exports: AdminResultsManager.
 * APIs: /api/v1/admin/results.
 * Client Component ('use client') | Hooks: useState, useRouter.
 * Scope: Mounted inside /[locale]/admin/* routes and guarded by /ffadmin or /staff-admin session access.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useState } from 'react';
import { toast } from 'sonner';
import { BarChart3, History, Settings2 } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import type { Match, Tournament } from '@/types/database';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export function AdminResultsManager({
  tournaments,
  matches,
  teams,
  results,
  history,
}: {
  tournaments: Array<Pick<Tournament, 'id' | 'title_en'>>;
  matches: Array<Match & { tournaments: { title_en: string } | null }>;
  teams: Array<{ id: string; team_name: string; tournament_id: string }>;
  results: Array<{
    id: string;
    match_id: string;
    team_id: string;
    placement: number;
    kills: number;
    placement_points: number;
    kill_points: number;
    total_points: number;
    verification_status: string;
    teams: { team_name: string } | null;
    matches: { match_number: number } | null;
  }>;
  history: Array<{
    id: string;
    previous_placement: number | null;
    previous_kills: number | null;
    previous_total_points: number | null;
    new_placement: number;
    new_kills: number;
    new_total_points: number;
    reason: string;
    created_at: string;
    teams: { team_name: string } | null;
  }>;
}) {
  const router = useRouter();

  // Scoring rule state
  const [ruleTournamentId, setRuleTournamentId] = useState(tournaments[0]?.id ?? '');
  const [killPointValue, setKillPointValue] = useState(1);
  const [placementJson, setPlacementJson] = useState(
    '{"1": 12, "2": 9, "3": 8, "4": 7, "5": 6, "6": 5, "7": 4, "8": 3, "9": 2, "10": 1}'
  );

  // Result entry state
  const [matchId, setMatchId] = useState(matches[0]?.id ?? '');
  const selectedMatch = matches.find((m) => m.id === matchId) ?? null;
  const matchScopedTeams = selectedMatch
    ? teams.filter((tm) => tm.tournament_id === selectedMatch.tournament_id)
    : teams;
  const [teamId, setTeamId] = useState(() => {
    const firstMatch = matches[0];
    if (!firstMatch) return teams[0]?.id ?? '';
    return teams.find((tm) => tm.tournament_id === firstMatch.tournament_id)?.id ?? '';
  });
  const effectiveTeamId = matchScopedTeams.some((t) => t.id === teamId)
    ? teamId
    : matchScopedTeams[0]?.id ?? '';
  const [placement, setPlacement] = useState(1);
  const [kills, setKills] = useState(0);
  const [reason, setReason] = useState('Official verified lobby result');
  const [busy, setBusy] = useState(false);

  const handleSaveScoringRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const parsedPlacement = JSON.parse(placementJson) as Record<string, number>;
      const res = await fetch('/api/v1/admin/results', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournament_id: ruleTournamentId,
          kill_point_value: killPointValue,
          placement_points: parsedPlacement,
          tie_break_rules: ['total_points', 'placement_points', 'kills', 'best_placement'],
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Failed to save scoring rules');
      else toast.success('Tournament scoring rules updated.');
    } catch {
      toast.error('Placement points must be valid JSON.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitResult = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/results', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          match_id: matchId,
          team_id: effectiveTeamId,
          placement,
          kills,
          reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Failed to record result');
      else {
        toast.success('Match score calculated server-side and published.');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
        <span>
          Manage fixed room seats, Win/Loss awards, Kills &amp; per-player holds inside the Match Console.
        </span>
        <Button size="sm" variant="outline" asChild>
          <Link href="/admin/tournaments">Open Players &amp; Match Console</Link>
        </Button>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-violet-400" />
              <span>Configurable Scoring Matrix</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveScoringRule} className="space-y-3">
              <div className="space-y-1.5">
                <Label>Tournament</Label>
                <select
                  value={ruleTournamentId}
                  onChange={(e) => setRuleTournamentId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                >
                  {tournaments.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title_en}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Points Per Kill</Label>
                <Input
                  type="number"
                  step="0.5"
                  min={0}
                  value={killPointValue}
                  onChange={(e) => setKillPointValue(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Placement Points JSON</Label>
                <Input value={placementJson} onChange={(e) => setPlacementJson(e.target.value)} />
              </div>
              <Button type="submit" disabled={busy || !ruleTournamentId}>
                Save Scoring Rules
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-cyan-400" />
              <span>Enter / Correct Match Score</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmitResult} className="space-y-3">
              <div className="space-y-1.5">
                <Label>Match</Label>
                <select
                  value={matchId}
                  onChange={(e) => {
                    const nextMid = e.target.value;
                    setMatchId(nextMid);
                    const nextM = matches.find((m) => m.id === nextMid);
                    if (nextM) {
                      const firstScoped = teams.find((t) => t.tournament_id === nextM.tournament_id);
                      setTeamId(firstScoped?.id ?? '');
                    }
                  }}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                >
                  {matches.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.tournaments?.title_en} — Match #{m.match_number}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Match Player / Team ({matchScopedTeams.length})</Label>
                <select
                  value={effectiveTeamId}
                  onChange={(e) => setTeamId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                >
                  {matchScopedTeams.length === 0 ? (
                    <option value="">No joined players/teams in this match</option>
                  ) : (
                    matchScopedTeams.map((tm) => (
                      <option key={tm.id} value={tm.id}>
                        {tm.team_name}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Placement</Label>
                  <Input
                    type="number"
                    min={1}
                    max={100}
                    value={placement}
                    onChange={(e) => setPlacement(Number(e.target.value))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Kills</Label>
                  <Input
                    type="number"
                    min={0}
                    max={200}
                    value={kills}
                    onChange={(e) => setKills(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Audit Reason (Mandatory for Corrections)</Label>
                <Input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} />
              </div>
              <Button type="submit" disabled={busy || !matchId || !effectiveTeamId}>
                Publish Verified Score
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Published Match Results</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {results.map((r) => (
            <div
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3 text-sm"
            >
              <span>
                <strong>{r.teams?.team_name}</strong> (Match #{r.matches?.match_number}) — Rank #{r.placement},{' '}
                {r.kills} kills
              </span>
              <div className="flex items-center gap-2">
                <Badge variant={r.verification_status === 'corrected' ? 'warning' : 'success'}>
                  {r.verification_status}
                </Badge>
                <span className="font-bold text-cyan-300">{r.total_points} pts</span>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-amber-400" />
            <span>Immutable Score Change History</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {history.map((h) => (
            <div key={h.id} className="rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3 text-xs">
              <p className="font-semibold text-white">
                {h.teams?.team_name}: {h.previous_total_points ?? 'New'} → {h.new_total_points} pts
              </p>
              <p className="text-slate-400">
                Reason: {h.reason} • {new Date(h.created_at).toLocaleString()}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
