'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Coins,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';
import {
  computeSideWinnerSplits,
  resolveSeatSide,
  type WinnerSplitPreset,
} from '@/lib/tournaments/prize-calculator';

interface ParticipantOption {
  key: string;
  seatNumber: number | null;
  playerIgn: string;
  playerUid: string;
  userId: string | null;
  teamName: string;
  source: string;
  username?: string;
  paymentAmount?: number;
  side?: 'A' | 'B';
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
  username?: string;
  playerIgn: string;
  playerUid: string;
  seatNumber?: number | null;
  side: 'A' | 'B';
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
      side: 'A',
      tokens: pool > 0 ? Math.round(pool * 0.6) : 100,
      tokenCurrency: 'A',
    },
    {
      rank: 2,
      userId: '',
      playerIgn: '',
      playerUid: '',
      side: 'B',
      tokens: pool > 0 ? Math.round(pool * 0.25) : 50,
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
  const [entryFee, setEntryFee] = useState(0);
  const [totalCollected, setTotalCollected] = useState(0);
  const [ownerMarginPercent, setOwnerMarginPercent] = useState(4);
  const [splitPreset, setSplitPreset] = useState<WinnerSplitPreset>('side_a');

  const [rows, setRows] = useState<WinnerRowDraft[]>(() => buildDefaultWinnerRows(prizePool));
  const [markCompleted, setMarkCompleted] = useState(true);
  const [releaseConfirmed, setReleaseConfirmed] = useState(false);
  const [pendingDeleteIdx, setPendingDeleteIdx] = useState<number | null>(null);

  const buildRowsFromParticipants = useCallback(
    (
      parts: ParticipantOption[],
      fee: number,
      collected: number,
      marginPct: number,
      preset: WinnerSplitPreset
    ) => {
      const validParts = parts.filter((p) => Boolean(p.userId));
      if (validParts.length === 0) return;

      const split = computeSideWinnerSplits({
        entryFee: fee,
        ownerMarginPercent: marginPct,
        preset,
        totalPoolOverride: collected > 0 ? collected : validParts.length * fee,
        participants: validParts.map((p, idx) => {
          const seat = p.seatNumber ?? idx + 1;
          return {
            registrationId: p.key,
            userId: String(p.userId),
            seatNumber: seat,
            playerIgn: p.playerIgn,
            playerUid: p.playerUid,
            sideOverride: p.side ?? resolveSeatSide(seat),
          };
        }),
      });

      const partById = new Map(validParts.map((p) => [p.key, p]));
      const nextRows: WinnerRowDraft[] = split.payouts.map((out) => {
        const src = partById.get(out.registrationId);
        return {
          rank: out.rank,
          userId: out.userId,
          username: src?.username,
          playerIgn: out.playerIgn,
          playerUid: out.playerUid,
          seatNumber: out.seatNumber,
          side: out.side,
          tokens: out.suggestedTokens,
          tokenCurrency: 'A',
        };
      });
      setRows(nextRows);
      setSplitPreset(preset);
    },
    []
  );

  const loadParticipants = useCallback(async () => {
    setLoading(true);
    try {
      const [winnersRes, inspectRes] = await Promise.all([
        fetch(`/api/v1/admin/matches/winners?tournamentId=${encodeURIComponent(tournamentId)}`),
        fetch(`/api/v1/admin/tournaments/${encodeURIComponent(tournamentId)}/inspect`),
      ]);

      let mergedParts: ParticipantOption[] = [];
      let regPlayers: RegisteredPlayer[] = [];
      let fee = 0;
      let collected = 0;

      if (winnersRes.ok) {
        const wd = await winnersRes.json();
        mergedParts = (wd.participants ?? []) as ParticipantOption[];
        regPlayers = (wd.registeredPlayers ?? []) as RegisteredPlayer[];
      }

      if (inspectRes.ok) {
        const idata = await inspectRes.json();
        fee = Number(idata.tournament?.entry_fee ?? 0);
        collected = Number(idata.collection?.totalCollected ?? 0);
        const inspectParts = (idata.participants ?? []) as Array<{
          registrationId: string;
          seatNumber: number;
          side: 'A' | 'B';
          userId: string;
          username: string;
          playerIgn: string;
          playerUid: string;
          teamName: string;
          paymentAmount: number;
        }>;

        if (inspectParts.length > 0) {
          mergedParts = inspectParts.map((ip) => ({
            key: ip.registrationId,
            seatNumber: ip.seatNumber,
            playerIgn: ip.playerIgn,
            playerUid: ip.playerUid,
            userId: ip.userId,
            teamName: ip.teamName,
            source: 'Joined Lobby',
            username: ip.username,
            paymentAmount: ip.paymentAmount,
            side: ip.side,
          }));
        }
      }

      setParticipants(mergedParts);
      setPlayers(regPlayers);
      setEntryFee(fee);
      setTotalCollected(collected);

      if (mergedParts.some((p) => Boolean(p.userId))) {
        buildRowsFromParticipants(mergedParts, fee, collected, 4, 'side_a');
      }
    } finally {
      setLoading(false);
    }
  }, [buildRowsFromParticipants, tournamentId]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadParticipants();
    }, 0);
    return () => clearTimeout(t);
  }, [loadParticipants]);

  const selectRegisteredUserForRow = (index: number, userId: string) => {
    const found = players.find((p) => p.id === userId);
    setRows((prev) =>
      prev.map((row, i) =>
        i === index
          ? {
              ...row,
              userId,
              username: found?.username,
              playerIgn: row.playerIgn || found?.game_nickname || found?.username || '',
              playerUid: row.playerUid || found?.freefire_uid || '',
            }
          : row
      )
    );
  };

  const sideARows = useMemo(
    () =>
      rows
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => row.side !== 'B'),
    [rows]
  );

  const sideBRows = useMemo(
    () =>
      rows
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => row.side === 'B'),
    [rows]
  );

  const activeWinners = rows.filter((r) => r.playerIgn.trim().length > 0 && r.tokens > 0 && Boolean(r.userId));
  const totalTokensToCredit = activeWinners.reduce((sum, r) => sum + r.tokens, 0);
  const effectiveCollected = totalCollected > 0 ? totalCollected : participants.length * entryFee;
  const ownerProfitDelta = effectiveCollected - totalTokensToCredit;

  const submitRelease = async () => {
    if (activeWinners.length === 0) {
      toast.error('Enter positive winning tokens on at least 1 joined player account.');
      return;
    }
    if (!releaseConfirmed) {
      setReleaseConfirmed(true);
      return;
    }

    const sortedWinners = [...activeWinners]
      .sort((a, b) => b.tokens - a.tokens)
      .map((w, i) => ({
        rank: i + 1,
        userId: w.userId,
        playerIgn: w.playerIgn,
        playerUid: w.playerUid,
        tokens: w.tokens,
        tokenCurrency: w.tokenCurrency,
      }));

    setSubmitting(true);
    try {
      const res = await fetch('/api/v1/admin/matches/winners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId,
          matchId: matchId ?? null,
          markCompleted,
          note: `Match Prize Release (${ownerMarginPercent}% Margin • ${totalTokensToCredit} Tokens)`,
          winners: sortedWinners,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not release winner tokens');
        return;
      }
      toast.success(
        `Confirmed! Released ${data.totalCredited ?? totalTokensToCredit} tokens to ${data.releasedCount} account(s)!`
      );
      onCompleted();
    } finally {
      setSubmitting(false);
    }
  };

  const renderPlayerRow = (row: WinnerRowDraft, idx: number, accent: 'cyan' | 'rose') => {
    const borderTone = accent === 'cyan' ? 'border-cyan-500/30 bg-slate-900/80' : 'border-rose-500/30 bg-slate-900/80';
    return (
      <div key={`side-row-${idx}`} className={`rounded-xl border ${borderTone} p-3 space-y-2.5`}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {row.seatNumber ? (
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                  Seat #{row.seatNumber}
                </span>
              ) : (
                <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                  #{row.rank}
                </span>
              )}
              <span className="truncate text-sm font-bold text-white">
                {row.playerIgn || 'Pick Account Below'}
              </span>
            </div>
            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
              {row.username ? `@${row.username}` : 'Unlinked'}
              {row.playerUid ? ` • UID: ${row.playerUid}` : ''}
            </p>
          </div>
          {rows.length > 1 && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Delete winner row"
              onClick={() => setPendingDeleteIdx(idx)}
              className="h-8 w-8 shrink-0 p-0 text-rose-400 hover:bg-rose-500/15 hover:text-rose-300"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="grid gap-2 sm:grid-cols-12">
          {!row.userId && (
            <div className="sm:col-span-6">
              <Label className="text-[10px] text-slate-400">Account *</Label>
              <select
                value={row.userId}
                onChange={(e) => {
                  selectRegisteredUserForRow(idx, e.target.value);
                  setReleaseConfirmed(false);
                }}
                className="h-9 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white"
              >
                <option value="">-- Select Account --</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.game_nickname || p.username} (@{p.username})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={row.userId ? 'sm:col-span-7' : 'sm:col-span-6'}>
            <Label className="text-[10px] text-amber-300">Release Tokens (Editable)</Label>
            <div className="flex gap-1.5">
              <Input
                type="number"
                min={0}
                max={10000}
                value={row.tokens}
                onChange={(e) => {
                  const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                  setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, tokens: val } : r)));
                  setReleaseConfirmed(false);
                }}
                className="h-9 font-mono text-sm font-bold text-emerald-300"
              />
              <select
                value={row.tokenCurrency}
                onChange={(e) => {
                  const cur = e.target.value === 'AR' ? 'AR' : 'A';
                  setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, tokenCurrency: cur } : r)));
                }}
                className="h-9 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs font-semibold text-amber-300"
              >
                <option value="A">A</option>
                <option value="AR">AR</option>
              </select>
            </div>
          </div>

          {row.userId && (
            <div className="sm:col-span-5">
              <Label className="text-[10px] text-slate-400">IGN Label</Label>
              <Input
                value={row.playerIgn}
                onChange={(e) => {
                  const val = e.target.value;
                  setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, playerIgn: val } : r)));
                  setReleaseConfirmed(false);
                }}
                className="h-9 text-xs"
              />
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <Card className="border-amber-400/50 bg-slate-950/95 shadow-2xl">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-xl text-amber-300">
            <Trophy className="h-5 w-5" />
            <span>Declare Winners &amp; Release A Tokens — {title}</span>
          </CardTitle>
          <CardDescription className="mt-1 text-slate-300">
            Team A (Side 1) &amp; Team B (Side 2) joined players are auto-loaded with default editable payout amounts.
          </CardDescription>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          <X className="h-4 w-4" /> Close
        </Button>
      </CardHeader>

      <CardContent className="space-y-5 pt-4">
        {/* Margin & Quick Side Winner Presets */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Fill Winning Side:
            </span>
            <Button
              type="button"
              size="sm"
              variant={splitPreset === 'side_a' ? 'default' : 'outline'}
              onClick={() => buildRowsFromParticipants(participants, entryFee, totalCollected, ownerMarginPercent, 'side_a')}
            >
              Team A Won ({sideARows.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={splitPreset === 'side_b' ? 'default' : 'outline'}
              onClick={() => buildRowsFromParticipants(participants, entryFee, totalCollected, ownerMarginPercent, 'side_b')}
            >
              Team B Won ({sideBRows.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={splitPreset === 'top_3_br' ? 'default' : 'outline'}
              onClick={() => buildRowsFromParticipants(participants, entryFee, totalCollected, ownerMarginPercent, 'top_3_br')}
            >
              Top 3 BR Split
            </Button>
            <Button
              type="button"
              size="sm"
              variant={splitPreset === 'even_all' ? 'default' : 'outline'}
              onClick={() => buildRowsFromParticipants(participants, entryFee, totalCollected, ownerMarginPercent, 'even_all')}
            >
              Equal Both Sides
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Label className="text-xs text-slate-300">Owner Margin %</Label>
            <Input
              type="number"
              min={0}
              max={30}
              value={ownerMarginPercent}
              onChange={(e) => {
                const nextM = Math.min(30, Math.max(0, Number(e.target.value || 0)));
                setOwnerMarginPercent(nextM);
                if (participants.some((p) => Boolean(p.userId))) {
                  buildRowsFromParticipants(participants, entryFee, totalCollected, nextM, splitPreset);
                }
              }}
              className="h-8 w-20 text-center font-mono text-xs"
            />
          </div>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-slate-400">Loading Team A &amp; Team B lobby players...</p>
        ) : (
          /* Two-Column Side-by-Side Split: [ Team A Side Players || Team B Side Players ] */
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2.5 rounded-2xl border border-cyan-500/35 bg-cyan-950/10 p-3.5">
              <div className="flex items-center justify-between border-b border-cyan-500/20 pb-2">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-cyan-300">
                  <Users className="h-3.5 w-3.5" />
                  Team A (Side 1) — {sideARows.length} Player(s)
                </span>
                <Badge variant="default">Side A</Badge>
              </div>
              {sideARows.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">No Side A players in list.</p>
              ) : (
                <div className="space-y-2.5">
                  {sideARows.map(({ row, index }) => renderPlayerRow(row, index, 'cyan'))}
                </div>
              )}
            </div>

            <div className="space-y-2.5 rounded-2xl border border-rose-500/35 bg-rose-950/10 p-3.5">
              <div className="flex items-center justify-between border-b border-rose-500/20 pb-2">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-rose-300">
                  <Users className="h-3.5 w-3.5" />
                  Team B (Side 2) — {sideBRows.length} Player(s)
                </span>
                <Badge variant="danger">Side B</Badge>
              </div>
              {sideBRows.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">No Side B players in list.</p>
              ) : (
                <div className="space-y-2.5">
                  {sideBRows.map(({ row, index }) => renderPlayerRow(row, index, 'rose'))}
                </div>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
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
                    side: prev.length % 2 === 0 ? 'A' : 'B',
                    tokens: 20,
                    tokenCurrency: 'A',
                  },
                ])
              }
            >
              <Plus className="h-3.5 w-3.5" /> Add Manual Winner Slot
            </Button>
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={markCompleted}
              onChange={(e) => setMarkCompleted(e.target.checked)}
            />
            <span>Mark Match &amp; Tournament = Completed</span>
          </label>
        </div>

        {/* Final Confirmation Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-4">
          <div className="space-y-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">{activeWinners.length} Winner(s)</Badge>
              <Badge variant="warning">Total Release: {totalTokensToCredit} A Tokens</Badge>
              {effectiveCollected > 0 && (
                <Badge variant="muted">
                  Collected: {effectiveCollected} • Owner Margin: {ownerProfitDelta >= 0 ? `+${ownerProfitDelta}` : ownerProfitDelta}
                </Badge>
              )}
            </div>
            <p className="text-slate-300">
              {releaseConfirmed
                ? 'Confirmation armed — click again to release A Tokens to winner wallets & push notifications!'
                : 'Winners earn withdrawable A Tokens. Review amounts above, then click Confirm & Release.'}
            </p>
          </div>
          <Button
            type="button"
            disabled={submitting || activeWinners.length === 0}
            className={releaseConfirmed ? 'bg-emerald-600 text-white hover:bg-emerald-500' : ''}
            onClick={submitRelease}
          >
            {releaseConfirmed ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>{submitting ? 'Releasing...' : `CONFIRM RELEASE (${totalTokensToCredit} A)`}</span>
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

      <ConfirmActionDialog
        open={pendingDeleteIdx !== null}
        title="Remove Winner Row?"
        description={
          pendingDeleteIdx !== null && rows[pendingDeleteIdx]
            ? `Remove ${rows[pendingDeleteIdx].playerIgn || `Row #${pendingDeleteIdx + 1}`} from this payout batch?`
            : 'Remove this winner row?'
        }
        confirmLabel="Confirm Remove"
        variant="danger"
        onCancel={() => setPendingDeleteIdx(null)}
        onConfirm={() => {
          if (pendingDeleteIdx === null) return;
          setRows((prev) => prev.filter((_, i) => i !== pendingDeleteIdx));
          setReleaseConfirmed(false);
          setPendingDeleteIdx(null);
        }}
      />
    </Card>
  );
}
