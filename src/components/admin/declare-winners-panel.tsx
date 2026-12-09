'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Trophy, Coins, Plus, Trash2, CheckCircle2, X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface ParticipantOption {
  key: string;
  seatNumber: number | null;
  playerIgn: string;
  playerUid: string;
  userId: string | null;
  teamName: string;
  source: string;
}

interface RegisteredPlayer {
  id: string;
  username: string;
  game_nickname: string | null;
  freefire_uid: string | null;
}

interface WinnerRowDraft {
  rank: number;
  userId: string;
  playerIgn: string;
  playerUid: string;
  tokens: number;
  tokenCurrency: 'A' | 'AR';
}

function buildDefaultWinnerRows(prizePool: number): WinnerRowDraft[] {
  const pool = Math.max(0, Math.round(prizePool || 0));
  return [
    {
      rank: 1,
      userId: '',
      playerIgn: '',
      playerUid: '',
      tokens: pool > 0 ? Math.round(pool * 0.6) : 100,
      tokenCurrency: 'A',
    },
    {
      rank: 2,
      userId: '',
      playerIgn: '',
      playerUid: '',
      tokens: pool > 0 ? Math.round(pool * 0.25) : 50,
      tokenCurrency: 'A',
    },
    {
      rank: 3,
      userId: '',
      playerIgn: '',
      playerUid: '',
      tokens: pool > 0 ? Math.max(0, pool - Math.round(pool * 0.6) - Math.round(pool * 0.25)) : 25,
      tokenCurrency: 'A',
    },
  ];
}

export function DeclareWinnersPanel({
  tournamentId,
  matchId,
  title,
  prizePool,
  onClose,
  onCompleted,
}: {
  tournamentId: string;
  matchId?: string | null;
  title: string;
  prizePool: number;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [participants, setParticipants] = useState<ParticipantOption[]>([]);
  const [players, setPlayers] = useState<RegisteredPlayer[]>([]);
  const [rows, setRows] = useState<WinnerRowDraft[]>(() => buildDefaultWinnerRows(prizePool));
  const [markCompleted, setMarkCompleted] = useState(true);
  const [releaseConfirmed, setReleaseConfirmed] = useState(false);

  const loadParticipants = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/v1/admin/matches/winners?tournamentId=${encodeURIComponent(tournamentId)}`
      );
      if (res.ok) {
        const d = await res.json();
        setParticipants((d.participants ?? []) as ParticipantOption[]);
        setPlayers((d.registeredPlayers ?? []) as RegisteredPlayer[]);
      }
    } finally {
      setLoading(false);
    }
  }, [tournamentId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadParticipants();
    }, 0);
    return () => clearTimeout(t);
  }, [loadParticipants]);

  const selectParticipantForRow = (index: number, participantKey: string) => {
    const found = participants.find((p) => p.key === participantKey);
    if (!found) return;
    setRows((prev) =>
      prev.map((row, i) =>
        i === index
          ? {
              ...row,
              userId: found.userId ?? row.userId,
              playerIgn: found.playerIgn,
              playerUid: found.playerUid,
            }
          : row
      )
    );
  };

  const selectRegisteredUserForRow = (index: number, userId: string) => {
    const found = players.find((p) => p.id === userId);
    setRows((prev) =>
      prev.map((row, i) =>
        i === index
          ? {
              ...row,
              userId,
              playerIgn: row.playerIgn || found?.game_nickname || found?.username || '',
              playerUid: row.playerUid || found?.freefire_uid || '',
            }
          : row
      )
    );
  };

  const activeWinners = rows.filter((r) => r.playerIgn.trim().length > 0 && r.tokens > 0);
  const totalTokensToCredit = activeWinners.reduce((sum, r) => sum + (r.userId ? r.tokens : 0), 0);

  const submitRelease = async () => {
    if (activeWinners.length === 0) {
      toast.error('Select or enter at least 1 winner and token amount.');
      return;
    }
    const hasMissingAccount = activeWinners.some((w) => !w.userId);
    if (hasMissingAccount) {
      toast.error('Select a registered User Account for each winning rank so tokens can credit cleanly.');
      return;
    }
    if (!releaseConfirmed) {
      setReleaseConfirmed(true);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/admin/matches/winners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId,
          matchId: matchId ?? null,
          markCompleted,
          winners: activeWinners,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not release winner tokens');
        return;
      }
      toast.success(
        `Confirmed! Released winner tokens to ${data.releasedCount} account(s) & notified players.`
      );
      onCompleted();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="border-amber-400/50 bg-slate-950/95 shadow-2xl">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-xl text-amber-300">
            <Trophy className="h-5 w-5" />
            <span>Declare Winners &amp; Release Tokens — {title}</span>
          </CardTitle>
          <CardDescription className="mt-1">
            Select Match Rank Winners (#1, #2, #3...), verify token amounts, and confirm instant atomic token release to winner wallets.
          </CardDescription>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          <X className="h-4 w-4" /> Close
        </Button>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {loading ? (
          <p className="text-xs text-slate-400">Loading joined lobby participants...</p>
        ) : (
          <div className="space-y-3">
            {rows.map((row, idx) => (
              <div
                key={`win-row-${idx}`}
                className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 sm:grid-cols-12 sm:items-end"
              >
                <div className="space-y-1 sm:col-span-1">
                  <Label className="text-[11px]">Rank</Label>
                  <Input
                    type="number"
                    min={1}
                    max={20}
                    value={row.rank}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 1;
                      setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, rank: val } : r)));
                      setReleaseConfirmed(false);
                    }}
                  />
                </div>

                {participants.length > 0 && (
                  <div className="space-y-1 sm:col-span-3">
                    <Label className="text-[11px] text-cyan-300">Joined Lobby Seat / Player</Label>
                    <select
                      defaultValue=""
                      onChange={(e) => selectParticipantForRow(idx, e.target.value)}
                      className="h-9 w-full rounded-lg border border-cyan-500/35 bg-slate-950 px-2 text-xs text-white"
                    >
                      <option value="">-- Pick Lobby Player --</option>
                      {participants.map((p) => (
                        <option key={p.key} value={p.key}>
                          {p.seatNumber ? `Seat #${p.seatNumber} • ` : ''}
                          {p.playerIgn} {p.playerUid ? `(${p.playerUid})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className={`space-y-1 ${participants.length > 0 ? 'sm:col-span-3' : 'sm:col-span-4'}`}>
                  <Label className="text-[11px]">Winner Wallet Account *</Label>
                  <select
                    value={row.userId}
                    onChange={(e) => {
                      selectRegisteredUserForRow(idx, e.target.value);
                      setReleaseConfirmed(false);
                    }}
                    className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white"
                  >
                    <option value="">-- Select Registered Account --</option>
                    {players.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.game_nickname || p.username} (@{p.username})
                        {p.freefire_uid ? ` • ${p.freefire_uid}` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px]">Winner IGN</Label>
                  <Input
                    value={row.playerIgn}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, playerIgn: val } : r)));
                      setReleaseConfirmed(false);
                    }}
                    placeholder="Player IGN"
                  />
                </div>

                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px] text-amber-300">Reward Tokens</Label>
                  <div className="flex gap-1">
                    <Input
                      type="number"
                      min={0}
                      value={row.tokens}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, tokens: val } : r)));
                        setReleaseConfirmed(false);
                      }}
                    />
                    <select
                      value={row.tokenCurrency}
                      onChange={(e) => {
                        const cur = e.target.value === 'AR' ? 'AR' : 'A';
                        setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, tokenCurrency: cur } : r)));
                      }}
                      className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-1.5 text-xs text-amber-300"
                    >
                      <option value="A">A</option>
                      <option value="AR">AR</option>
                    </select>
                  </div>
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  {rows.length > 1 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setRows((prev) => prev.filter((_, i) => i !== idx));
                        setReleaseConfirmed(false);
                      }}
                      className="text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              setRows((prev) => [
                ...prev,
                {
                  rank: prev.length + 1,
                  userId: '',
                  playerIgn: '',
                  playerUid: '',
                  tokens: 10,
                  tokenCurrency: 'A',
                },
              ])
            }
          >
            <Plus className="h-3.5 w-3.5" /> Add Another Winner Rank
          </Button>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={markCompleted}
              onChange={(e) => setMarkCompleted(e.target.checked)}
            />
            <span>Mark Match &amp; Tournament Status = Completed</span>
          </label>
        </div>

        {/* Final Confirmation Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-4">
          <div className="space-y-1 text-xs">
            <div className="flex items-center gap-2">
              <Badge variant="success">{activeWinners.length} Winner(s) Selected</Badge>
              <Badge variant="warning">Total Release: {totalTokensToCredit} Tokens</Badge>
            </div>
            <p className="text-slate-300">
              {releaseConfirmed
                ? 'Confirmation armed — click again to execute atomic token credits & push notifications!'
                : 'Review winners above, then click Confirm & Release Winner Tokens.'}
            </p>
          </div>
          <Button
            type="button"
            disabled={submitting}
            className={releaseConfirmed ? 'bg-emerald-600 text-white hover:bg-emerald-500' : ''}
            onClick={submitRelease}
          >
            {releaseConfirmed ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>{submitting ? 'Releasing...' : `CONFIRM RELEASE (${totalTokensToCredit} Tokens)`}</span>
              </>
            ) : (
              <>
                <Coins className="h-4 w-4" />
                <span>Confirm &amp; Release Winner Tokens</span>
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
