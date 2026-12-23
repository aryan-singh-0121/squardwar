'use client';

/**
 * File: src/components/admin/declare-winners-panel.tsx
 * Kya Kam Hai (Job): Admin Console component (declare-winners-panel) managing tournament/match/player/finance operations.
 * Controls Features: Passcode-protected (922915) post-award winner/token edits, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: DeclareWinnersPanel.
 * Endpoints: /api/v1/admin/matches/winners, /api/v1/admin/tournaments/.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Check,
  CheckCircle2,
  Coins,
  KeyRound,
  Lock,
  RotateCcw,
  Sparkles,
  Swords,
  Trophy,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  computeSideWinnerSplits,
  distributePoolAcrossWinners,
  resolveSeatSide,
  type WinnerSplitPreset,
} from '@/lib/tournaments/prize-calculator';

interface RosterPlayer {
  ign: string;
  uid: string;
}

interface MatchParticipant {
  key: string;
  seatNumber: number | null;
  playerIgn: string;
  playerUid: string;
  userId: string | null;
  teamName: string;
  source: string;
  username?: string;
  rosterPlayers?: RosterPlayer[];
  paymentAmount?: number;
  side?: 'A' | 'B';
  declaredOutcome?: 'win' | 'loss' | null;
  declaredTokens?: number | null;
  declaredKills?: number | null;
  declaredLocked?: boolean;
}

interface ParticipantPayoutDraft {
  key: string;
  seatNumber: number;
  side: 'A' | 'B';
  userId: string;
  username?: string;
  playerIgn: string;
  playerUid: string;
  teamName: string;
  rosterPlayers: RosterPlayer[];
  kills: number;
  tokens: number;
  tokenCurrency: 'A' | 'AR';
  declaredLocked?: boolean;
  declaredOutcome?: 'win' | 'loss' | null;
  declaredTokens?: number | null;
}

interface TournamentMeta {
  id: string;
  title_en: string;
  mode?: string;
  game_mode?: string;
  maximum_slots?: number;
  custom_team_size?: number;
  is_team_vs_team?: boolean;
  entry_fee?: number;
  winning_prize_tokens?: number;
  per_kill_tokens?: number;
}

export function DeclareWinnersPanel({
  tournamentId,
  matchId,
  title,
  prizePool,
  perKillTokens = 0,
  maximumSlots = 48,
  gameMode = 'custom',
  customTeamSize = 1,
  isTeamVsTeam = false,
  onClose,
  onCompleted,
}: {
  tournamentId: string;
  matchId?: string | null;
  title: string;
  prizePool: number;
  perKillTokens?: number;
  maximumSlots?: number;
  gameMode?: string;
  customTeamSize?: number;
  isTeamVsTeam?: boolean;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [participants, setParticipants] = useState<MatchParticipant[]>([]);
  const [meta, setMeta] = useState<TournamentMeta>({
    id: tournamentId,
    title_en: title,
    maximum_slots: maximumSlots,
    game_mode: gameMode,
    custom_team_size: customTeamSize,
    is_team_vs_team: isTeamVsTeam,
    winning_prize_tokens: prizePool,
    per_kill_tokens: perKillTokens,
  });

  const [entryFee, setEntryFee] = useState(0);
  const [totalCollected, setTotalCollected] = useState(0);
  const [collectionBreakdown, setCollectionBreakdown] = useState<{
    joinedCount: number;
    aCollected: number;
    arCollected: number;
  }>({ joinedCount: 0, aCollected: 0, arCollected: 0 });
  const [ownerMarginPercent, setOwnerMarginPercent] = useState(4);
  const [killRate, setKillRate] = useState(Math.max(0, perKillTokens));
  const [splitPreset, setSplitPreset] = useState<WinnerSplitPreset>('side_a');
  const [draftsByKey, setDraftsByKey] = useState<Record<string, ParticipantPayoutDraft>>({});
  const [markCompleted, setMarkCompleted] = useState(true);
  const [releaseConfirmed, setReleaseConfirmed] = useState(false);
  const [hasDeclaredLock, setHasDeclaredLock] = useState(false);
  const [editPasscodeUnlocked, setEditPasscodeUnlocked] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeModalOpen, setPasscodeModalOpen] = useState(false);
  const [passcodeModalError, setPasscodeModalError] = useState('');

  const assignDefaultPayouts = useCallback(
    (
      parts: MatchParticipant[],
      fee: number,
      collected: number,
      marginPct: number,
      preset: WinnerSplitPreset,
      zeroOnly = false
    ) => {
      const validParts = parts.filter((p) => Boolean(p.userId));
      const nextMap: Record<string, ParticipantPayoutDraft> = {};

      let payoutMap = new Map<string, number>();
      if (!zeroOnly && validParts.length > 0) {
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
        payoutMap = new Map(split.payouts.map((o) => [o.registrationId, o.suggestedTokens]));
      }

      parts.forEach((p, idx) => {
        const seat = p.seatNumber && p.seatNumber > 0 ? p.seatNumber : idx + 1;
        nextMap[p.key] = {
          key: p.key,
          seatNumber: seat,
          side: p.side ?? resolveSeatSide(seat),
          userId: p.userId ?? '',
          username: p.username,
          playerIgn: p.playerIgn,
          playerUid: p.playerUid,
          teamName: p.teamName,
          rosterPlayers: p.rosterPlayers ?? [],
          kills: Math.max(0, p.declaredKills ?? 0),
          tokens: p.declaredLocked ? Math.max(0, p.declaredTokens ?? 0) : zeroOnly ? 0 : payoutMap.get(p.key) ?? 0,
          tokenCurrency: 'A',
          declaredLocked: Boolean(p.declaredLocked),
          declaredOutcome: p.declaredOutcome ?? null,
          declaredTokens: p.declaredTokens ?? null,
        };
      });

      setDraftsByKey(nextMap);
      setSplitPreset(preset);
      setReleaseConfirmed(false);
    },
    []
  );

  const loadParticipants = useCallback(async () => {
    setLoading(true);
    try {
      const [winnersRes, inspectRes] = await Promise.all([
        fetch(`/api/v1/admin/matches/winners?tournamentId=${encodeURIComponent(tournamentId)}`, {
          cache: 'no-store',
        }),
        fetch(`/api/v1/admin/tournaments/${encodeURIComponent(tournamentId)}/inspect`, {
          cache: 'no-store',
        }),
      ]);

      let mergedParts: MatchParticipant[] = [];
      let fee = 0;
      let collected = 0;
      let aColl = 0;
      let arColl = 0;
      let joinedCnt = 0;
      let alreadyDeclared = false;
      let loadedMeta: TournamentMeta = {
        id: tournamentId,
        title_en: title,
        maximum_slots: maximumSlots,
        game_mode: gameMode,
        custom_team_size: customTeamSize,
        is_team_vs_team: isTeamVsTeam,
        winning_prize_tokens: prizePool,
        per_kill_tokens: perKillTokens,
      };

      if (winnersRes.ok) {
        const wd = await winnersRes.json();
        mergedParts = (wd.participants ?? []) as MatchParticipant[];
        if (wd.hasDeclaredResults) alreadyDeclared = true;
        if (wd.tournament) {
          loadedMeta = { ...loadedMeta, ...wd.tournament };
          fee = Number(wd.tournament.entry_fee ?? 0);
        }
      }

      if (inspectRes.ok) {
        const idata = await inspectRes.json();
        if (idata.hasDeclaredResults) alreadyDeclared = true;
        if (idata.tournament) {
          loadedMeta = { ...loadedMeta, ...idata.tournament };
          fee = Number(idata.tournament.entry_fee ?? fee);
        }
        collected = Number(idata.collection?.totalCollected ?? 0);
        aColl = Number(idata.collection?.aCollected ?? 0);
        arColl = Number(idata.collection?.arCollected ?? 0);
        joinedCnt = Number(idata.collection?.joinedCount ?? 0);
        const inspectParts = (idata.participants ?? []) as Array<{
          registrationId: string;
          seatNumber: number;
          side: 'A' | 'B';
          userId: string;
          username: string;
          playerIgn: string;
          playerUid: string;
          teamName: string;
          rosterPlayers?: RosterPlayer[];
          paymentAmount: number;
          declaredOutcome?: 'win' | 'loss' | null;
          declaredTokens?: number | null;
          declaredKills?: number | null;
          declaredLocked?: boolean;
        }>;

        if (inspectParts.length > 0) {
          mergedParts = inspectParts.map((ip) => ({
            key: ip.registrationId,
            seatNumber: ip.seatNumber,
            playerIgn: ip.playerIgn,
            playerUid: ip.playerUid,
            userId: ip.userId,
            teamName: ip.teamName,
            source: 'Joined Match',
            username: ip.username,
            rosterPlayers: ip.rosterPlayers ?? [],
            paymentAmount: ip.paymentAmount,
            side: ip.side,
            declaredOutcome: ip.declaredOutcome ?? null,
            declaredTokens: ip.declaredTokens ?? null,
            declaredKills: ip.declaredKills ?? null,
            declaredLocked: Boolean(ip.declaredLocked),
          }));
        }
      }

      if (!alreadyDeclared) {
        alreadyDeclared = mergedParts.some((p) => p.declaredLocked);
      }
      setHasDeclaredLock(alreadyDeclared);
      setEditPasscodeUnlocked('');
      setPasscodeInput('');

      const resolvedRate = Math.max(0, Number(loadedMeta.per_kill_tokens ?? perKillTokens ?? 0));
      const isBrMode =
        loadedMeta.game_mode === 'br_rank' || loadedMeta.game_mode === 'battle_royale';

      setMeta(loadedMeta);
      setKillRate(resolvedRate);
      setParticipants(mergedParts);
      setEntryFee(fee);
      setTotalCollected(collected);
      setCollectionBreakdown({
        joinedCount: joinedCnt || mergedParts.length,
        aCollected: aColl,
        arCollected: arColl,
      });

      const defaultPreset: WinnerSplitPreset = isBrMode ? 'top_3_br' : 'side_a';
      assignDefaultPayouts(
        mergedParts,
        fee,
        collected,
        4,
        defaultPreset,
        alreadyDeclared || resolvedRate > 0 || isBrMode
      );
    } finally {
      setLoading(false);
    }
  }, [
    assignDefaultPayouts,
    customTeamSize,
    gameMode,
    isTeamVsTeam,
    maximumSlots,
    perKillTokens,
    prizePool,
    title,
    tournamentId,
  ]);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadParticipants();
    }, 0);
    return () => clearTimeout(t);
  }, [loadParticipants]);

  const draftList = useMemo(() => Object.values(draftsByKey), [draftsByKey]);

  const resolvedSlotCount = useMemo(() => {
    const maxParticipantSeat = draftList.reduce(
      (max, d) => (d.seatNumber > max ? d.seatNumber : max),
      0
    );
    return Math.max(2, Number(meta.maximum_slots ?? maximumSlots ?? 2), maxParticipantSeat);
  }, [draftList, maximumSlots, meta.maximum_slots]);

  // Fixed numbered room map [1] | [2], [3] | [4], ... strictly matching this tournament's room seats
  const fixedRoomSlots = useMemo(() => {
    const bySeat = new Map<number, ParticipantPayoutDraft>();
    const unseated: ParticipantPayoutDraft[] = [];

    for (const draft of draftList) {
      if (draft.seatNumber >= 1 && !bySeat.has(draft.seatNumber)) {
        bySeat.set(draft.seatNumber, draft);
      } else {
        unseated.push(draft);
      }
    }

    if (unseated.length > 0) {
      let ptr = 0;
      for (let s = 1; s <= resolvedSlotCount && ptr < unseated.length; s += 1) {
        if (!bySeat.has(s)) {
          bySeat.set(s, { ...unseated[ptr], seatNumber: s, side: resolveSeatSide(s) });
          ptr += 1;
        }
      }
    }

    return Array.from({ length: resolvedSlotCount }, (_, idx) => {
      const seatNo = idx + 1;
      return {
        seatNumber: seatNo,
        side: resolveSeatSide(seatNo),
        occupant: bySeat.get(seatNo) ?? null,
      };
    });
  }, [draftList, resolvedSlotCount]);

  const sideACount = useMemo(
    () => draftList.filter((d) => d.side === 'A').length,
    [draftList]
  );
  const sideBCount = useMemo(
    () => draftList.filter((d) => d.side === 'B').length,
    [draftList]
  );

  const handleKillsChange = (key: string, nextKillsRaw: string) => {
    const nextKills = Math.max(0, Math.min(200, Math.round(Number(nextKillsRaw) || 0)));
    setDraftsByKey((prev) => {
      const curr = prev[key];
      if (!curr) return prev;
      const killDelta = (nextKills - curr.kills) * Math.max(0, killRate);
      const nextTokens = Math.max(0, Math.min(10000, curr.tokens + killDelta));
      return {
        ...prev,
        [key]: {
          ...curr,
          kills: nextKills,
          tokens: killRate > 0 ? nextTokens : curr.tokens,
        },
      };
    });
    setReleaseConfirmed(false);
  };

  const applyKillsOnlyReset = () => {
    setDraftsByKey((prev) => {
      const next: Record<string, ParticipantPayoutDraft> = {};
      for (const [k, d] of Object.entries(prev)) {
        next[k] = {
          ...d,
          tokens: Math.max(0, Math.min(10000, d.kills * Math.max(0, killRate))),
        };
      }
      return next;
    });
    setReleaseConfirmed(false);
  };

  const isLocked = hasDeclaredLock && !editPasscodeUnlocked;

  const promptPasscodeBox = () => {
    setPasscodeModalError('');
    setPasscodeModalOpen(true);
  };

  const activePayoutRows = useMemo(
    () => draftList.filter((r) => Boolean(r.userId)),
    [draftList]
  );
  const creditingRows = useMemo(
    () => draftList.filter((r) => Boolean(r.userId) && r.tokens > 0),
    [draftList]
  );
  const losingRows = useMemo(
    () => draftList.filter((r) => Boolean(r.userId) && r.tokens === 0),
    [draftList]
  );

  const totalTokensToCredit = creditingRows.reduce((sum, r) => sum + r.tokens, 0);
  const totalEnteredKills = draftList.reduce((sum, r) => sum + r.kills, 0);
  const effectiveCollected = totalCollected > 0 ? totalCollected : participants.length * entryFee;
  const ownerMarginTokens = Math.round(
    (effectiveCollected * Math.min(30, Math.max(0, ownerMarginPercent))) / 100
  );
  const distributablePool =
    effectiveCollected > 0
      ? Math.max(0, effectiveCollected - ownerMarginTokens)
      : Math.max(0, Number(meta.winning_prize_tokens ?? prizePool ?? 0));
  const ownerProfitDelta = effectiveCollected - totalTokensToCredit;

  const submitRelease = async () => {
    if (creditingRows.length === 0) {
      toast.error('Enter positive winning tokens (or Kills) on at least 1 joined player.');
      return;
    }
    if (isLocked) {
      promptPasscodeBox();
      return;
    }
    if (!releaseConfirmed) {
      setReleaseConfirmed(true);
      return;
    }

    const sortedPayload = [...activePayoutRows]
      .sort((a, b) => b.tokens - a.tokens || b.kills - a.kills || a.seatNumber - b.seatNumber)
      .map((w, idx) => ({
        rank: idx + 1,
        seatNumber: w.seatNumber,
        kills: w.kills,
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
          editPasscode: hasDeclaredLock ? editPasscodeUnlocked : undefined,
          note: `Match Payout (${ownerMarginPercent}% Margin • ${totalTokensToCredit} Tokens${totalEnteredKills > 0 ? ` • ${totalEnteredKills} Kills` : ''})`,
          winners: sortedPayload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not release winner tokens');
        return;
      }
      toast.success(
        `Confirmed! Released ${totalTokensToCredit} tokens to ${data.releasedCount} match player(s)!`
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
            <span>Declare Winners (Match Room Slots Only) — {meta.title_en || title}</span>
          </CardTitle>
          <CardDescription className="mt-1 text-slate-300">
            Only players who joined this specific tournament appear inside their fixed room seats below.
            {Number(meta.custom_team_size ?? 1) > 1
              ? ` Team Slot (${meta.custom_team_size}P/Team • 1 Payer Paid).`
              : ''}
          </CardDescription>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          <X className="h-4 w-4" /> Close
        </Button>
      </CardHeader>

      <CardContent className="space-y-4 pt-4">
        {/* Per-Match Financial & Slot Analysis Strip */}
        <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Lobby Slots
            </p>
            <p className="mt-1 font-mono text-base font-bold text-white">
              {collectionBreakdown.joinedCount || participants.length} / {resolvedSlotCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Side A: {sideACount} &bull; Side B: {sideBCount}
            </p>
          </div>
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
              Entry Collected
            </p>
            <p className="mt-1 font-mono text-base font-bold text-cyan-100">
              {effectiveCollected} Tokens
            </p>
            <p className="mt-0.5 text-[11px] text-cyan-200/80">
              A: {collectionBreakdown.aCollected} &bull; AR: {collectionBreakdown.arCollected}
            </p>
          </div>
          <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              Player Pool ({ownerMarginPercent}% Margin)
            </p>
            <p className="mt-1 font-mono text-base font-bold text-amber-200">
              {distributablePool} Tokens
            </p>
            <p className="mt-0.5 text-[11px] text-amber-200/80">
              Owner Cut: +{ownerMarginTokens} &bull; Fee {entryFee}
            </p>
          </div>
          <div
            className={`rounded-xl border p-3 ${
              ownerProfitDelta >= 0
                ? 'border-emerald-500/30 bg-emerald-950/20'
                : 'border-rose-500/45 bg-rose-950/25'
            }`}
          >
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
              Win / Loss &amp; Net
            </p>
            <p className="mt-1 font-mono text-base font-bold text-white">
              {creditingRows.length}W / {losingRows.length}L &bull; {totalTokensToCredit} Tokens
            </p>
            <p
              className={`mt-0.5 text-[11px] font-semibold ${
                ownerProfitDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'
              }`}
            >
              Net: {ownerProfitDelta >= 0 ? `+${ownerProfitDelta}` : ownerProfitDelta} Tokens
            </p>
          </div>
        </div>

        {hasDeclaredLock && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-950/20 px-3.5 py-2.5 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              {isLocked ? (
                <>
                  <Lock className="h-4 w-4 text-amber-300" />
                  <span>Results already assigned once. Enter admin passcode to edit Win/Loss or Awards.</span>
                </>
              ) : (
                <>
                  <Unlock className="h-4 w-4 text-emerald-300" />
                  <span>Passcode verified — editing unlocked.</span>
                </>
              )}
            </div>
            {isLocked ? (
              <div className="flex items-center gap-1.5">
                <Input
                  id="declare-panel-passcode"
                  type="password"
                  inputMode="numeric"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Admin edit passcode"
                  className="h-8 w-36 font-mono text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  className="h-8 bg-amber-400 font-bold text-slate-950 hover:bg-amber-300"
                  onClick={async () => {
                    const cleanCode = passcodeInput.trim();
                    if (!cleanCode) {
                      toast.error('Enter admin edit passcode.');
                      return;
                    }
                    try {
                      const verifyRes = await fetch('/api/v1/admin/matches/winners', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'verify_edit_passcode',
                          editPasscode: cleanCode,
                        }),
                      });
                      const verifyJson = await verifyRes.json().catch(() => null);
                      if (!verifyRes.ok || !verifyJson?.verified) {
                        toast.error(verifyJson?.error || 'Invalid passcode.');
                        return;
                      }
                      setEditPasscodeUnlocked(cleanCode);
                      toast.success('Passcode verified — edit unlocked!');
                    } catch {
                      toast.error('Could not verify passcode. Please retry.');
                    }
                  }}
                >
                  <KeyRound className="h-3.5 w-3.5" /> Unlock
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setEditPasscodeUnlocked('')}
                className="h-8 text-xs"
              >
                <Lock className="h-3.5 w-3.5" /> Re-Lock
              </Button>
            )}
          </div>
        )}

        {/* Per-Kill Rate & Quick Side Winner Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300">
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Fill:
            </span>
            <Button
              type="button"
              size="sm"
              variant={splitPreset === 'side_a' ? 'default' : 'outline'}
              disabled={sideACount === 0}
              onClick={() => {
                if (isLocked) {
                  promptPasscodeBox();
                  return;
                }
                assignDefaultPayouts(participants, entryFee, totalCollected, ownerMarginPercent, 'side_a');
              }}
            >
              Side A Won ({sideACount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={splitPreset === 'side_b' ? 'default' : 'outline'}
              disabled={sideBCount === 0}
              onClick={() => {
                if (isLocked) {
                  promptPasscodeBox();
                  return;
                }
                assignDefaultPayouts(participants, entryFee, totalCollected, ownerMarginPercent, 'side_b');
              }}
            >
              Side B Won ({sideBCount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={splitPreset === 'top_3_br' ? 'default' : 'outline'}
              disabled={participants.length === 0}
              onClick={() => {
                if (isLocked) {
                  promptPasscodeBox();
                  return;
                }
                assignDefaultPayouts(participants, entryFee, totalCollected, ownerMarginPercent, 'top_3_br');
              }}
            >
              Top 3 Split
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={participants.length === 0}
              onClick={() => {
                if (isLocked) {
                  promptPasscodeBox();
                  return;
                }
                applyKillsOnlyReset();
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Kills &times; Rate Only
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={creditingRows.length === 0 || distributablePool <= 0}
              className="border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
              onClick={() => {
                if (isLocked) {
                  promptPasscodeBox();
                  return;
                }
                const split = distributePoolAcrossWinners(
                  distributablePool,
                  creditingRows.map((r) => r.key)
                );
                setDraftsByKey((prev) => {
                  const next = { ...prev };
                  for (const [k, d] of Object.entries(next)) {
                    next[k] = { ...d, tokens: k in split ? split[k] : 0 };
                  }
                  return next;
                });
                setReleaseConfirmed(false);
                toast.success(`Split ${distributablePool} Tokens across ${creditingRows.length} winner(s).`);
              }}
            >
              Split Pool Among Win ({creditingRows.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={participants.length === 0}
              className="text-rose-200 hover:text-rose-100"
              onClick={() => {
                if (isLocked) {
                  promptPasscodeBox();
                  return;
                }
                setDraftsByKey((prev) => {
                  const next = { ...prev };
                  for (const [k, d] of Object.entries(next)) {
                    next[k] = { ...d, tokens: 0 };
                  }
                  return next;
                });
                setReleaseConfirmed(false);
              }}
            >
              All Loss (0)
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <Label className="flex items-center gap-1 text-xs text-cyan-300">
                <Swords className="h-3.5 w-3.5" /> A/Kill
              </Label>
              <Input
                type="number"
                min={0}
                max={1000}
                value={killRate}
                onChange={(e) => setKillRate(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                className="h-8 w-20 text-center font-mono text-xs text-cyan-200"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Label className="text-xs text-slate-300">Margin %</Label>
              <Input
                type="number"
                min={0}
                max={30}
                value={ownerMarginPercent}
                onChange={(e) => {
                  const nextM = Math.min(30, Math.max(0, Number(e.target.value || 0)));
                  setOwnerMarginPercent(nextM);
                }}
                className="h-8 w-16 text-center font-mono text-xs"
              />
            </div>
          </div>
        </div>

        {/* Fixed Free Fire Custom Room 2-Column Layout: [1] | [2], [3] | [4], ... */}
        {loading ? (
          <p className="py-8 text-center text-xs text-slate-400">
            Loading entered players inside fixed room slots...
          </p>
        ) : participants.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/50 p-8 text-center">
            <Users className="mx-auto mb-2 h-7 w-7 text-slate-500" />
            <p className="text-sm font-semibold text-white">No Players Joined This Tournament Yet</p>
            <p className="mt-1 text-xs text-slate-400">
              Only players who join this specific tournament can be assigned kills or winning tokens.
            </p>
          </div>
        ) : (
          <div className="space-y-2 rounded-2xl border border-slate-800 bg-[#0b101b] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
              <span>
                CONFIRMED PLAYERS WITH SEATS ({participants.length}/{resolvedSlotCount})
              </span>
              <span className="text-slate-400">
                {entryFee > 0 ? 'Token-Confirmed Players Only' : 'Confirmed Players Only'} &bull; Odd = Side A / Even = Side B
              </span>
            </div>

            <div className="grid max-h-[520px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 md:grid-cols-2">
              {fixedRoomSlots
                .filter((slot): slot is { seatNumber: number; side: 'A' | 'B'; occupant: ParticipantPayoutDraft } => Boolean(slot.occupant))
                .map(({ seatNumber, side, occupant }) => {

                const roster = occupant.rosterPlayers ?? [];
                const teamSummary =
                  roster.length > 1
                    ? roster
                        .slice(1)
                        .map((p) => `${p.ign} (${p.uid})`)
                        .join(', ')
                    : '';

                return (
                  <div
                    key={`occupied-seat-${seatNumber}-${occupant.key}`}
                    className={`rounded-xl border p-2.5 transition ${
                      occupant.tokens > 0
                        ? 'border-emerald-400/50 bg-emerald-950/20'
                        : 'border-cyan-500/35 bg-slate-900/90'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-black text-amber-300">
                          {seatNumber}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-white">
                              {occupant.playerIgn}
                            </span>
                            {(occupant.declaredLocked || hasDeclaredLock) && (
                              <span className="inline-flex items-center gap-0.5 rounded-full border border-emerald-400/45 bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-200">
                                <Check className="h-2.5 w-2.5" />
                                {occupant.tokens > 0 ? 'Win' : 'Loss'}
                              </span>
                            )}
                            {roster.length > 1 && (
                              <Badge variant="warning" className="text-[10px]">
                                {roster.length}P Team
                              </Badge>
                            )}
                          </div>
                          <p className="truncate font-mono text-[11px] text-cyan-300">
                            UID: {occupant.playerUid || 'N/A'}
                            {occupant.username ? ` • @${occupant.username}` : ''}
                          </p>
                          {teamSummary && (
                            <p className="mt-0.5 truncate text-[10px] text-slate-400" title={teamSummary}>
                              Roster: {teamSummary}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <div className="flex items-center gap-0.5 rounded-md border border-white/10 bg-slate-950 p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              if (isLocked) {
                                promptPasscodeBox();
                                return;
                              }
                              const killAmt = Math.max(0, occupant.kills * Math.max(0, killRate));
                              const assignedElsewhere = Math.max(0, totalTokensToCredit - occupant.tokens);
                              const remainingPool = distributablePool - assignedElsewhere;
                              const nextAmt =
                                occupant.tokens > 0
                                  ? occupant.tokens
                                  : Math.max(
                                      killAmt,
                                      remainingPool > 0
                                        ? remainingPool
                                        : Math.round((prizePool || effectiveCollected || 50) / Math.max(1, participants.length <= 2 ? 1 : 2))
                                    );
                              setDraftsByKey((prev) => ({
                                ...prev,
                                [occupant.key]: { ...occupant, tokens: nextAmt },
                              }));
                              setReleaseConfirmed(false);
                            }}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                              occupant.tokens > 0
                                ? 'bg-emerald-500 text-slate-950'
                                : 'text-slate-300 hover:text-emerald-300'
                            }`}
                          >
                            {occupant.tokens > 0 && (occupant.declaredLocked || hasDeclaredLock) && (
                              <Check className="h-2.5 w-2.5" />
                            )}
                            Win
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (isLocked) {
                                promptPasscodeBox();
                                return;
                              }
                              setDraftsByKey((prev) => ({
                                ...prev,
                                [occupant.key]: { ...occupant, tokens: 0 },
                              }));
                              setReleaseConfirmed(false);
                            }}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold transition ${
                              occupant.tokens === 0
                                ? 'bg-rose-500/25 text-rose-200'
                                : 'text-slate-400 hover:text-rose-300'
                            }`}
                          >
                            {occupant.tokens === 0 && (occupant.declaredLocked || hasDeclaredLock) && (
                              <Check className="h-2.5 w-2.5" />
                            )}
                            Loss
                          </button>
                        </div>
                        <Badge variant={side === 'A' ? 'default' : 'purple'} className="shrink-0 text-[10px]">
                          {side}
                        </Badge>
                      </div>
                    </div>

                    <div className="mt-2.5 grid grid-cols-12 items-end gap-2">
                      <div className="col-span-4 space-y-0.5">
                        <Label className="text-[10px] text-cyan-300">
                          Kills{killRate > 0 ? ` (×${killRate})` : ''}
                        </Label>
                        <Input
                          type="number"
                          min={0}
                          max={200}
                          readOnly={isLocked}
                          aria-label={`Seat ${seatNumber} Kills`}
                          value={occupant.kills}
                          onChange={(e) => {
                            if (isLocked) {
                              promptPasscodeBox();
                              return;
                            }
                            handleKillsChange(occupant.key, e.target.value);
                          }}
                          className="h-8 bg-slate-950 px-2 text-center font-mono text-xs font-bold text-cyan-200"
                        />
                      </div>

                      <div className="col-span-5 space-y-0.5">
                        <Label className="text-[10px] text-amber-300">Win Tokens</Label>
                        <Input
                          type="number"
                          min={0}
                          max={10000}
                          readOnly={isLocked}
                          aria-label={`Seat ${seatNumber} Win Tokens`}
                          value={occupant.tokens}
                          onChange={(e) => {
                            if (isLocked) {
                              promptPasscodeBox();
                              return;
                            }
                            const val = Math.max(0, Math.min(10000, Math.round(Number(e.target.value) || 0)));
                            setDraftsByKey((prev) => ({
                              ...prev,
                              [occupant.key]: { ...occupant, tokens: val },
                            }));
                            setReleaseConfirmed(false);
                          }}
                          className="h-8 bg-slate-950 px-2 text-right font-mono text-xs font-bold text-emerald-300"
                        />
                      </div>

                      <div className="col-span-3 space-y-0.5">
                        <Label className="text-[10px] text-slate-400">Type</Label>
                        <select
                          disabled={isLocked}
                          value={occupant.tokenCurrency}
                          onChange={(e) => {
                            if (isLocked) {
                              promptPasscodeBox();
                              return;
                            }
                            const cur = e.target.value === 'AR' ? 'AR' : 'A';
                            setDraftsByKey((prev) => ({
                              ...prev,
                              [occupant.key]: { ...occupant, tokenCurrency: cur },
                            }));
                          }}
                          className="h-8 w-full whitespace-nowrap rounded-md border border-slate-700 bg-slate-950 px-1.5 text-xs font-semibold text-amber-300"
                        >
                          <option value="A">A</option>
                          <option value="AR">AR</option>
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-400">
            Total Kills Entered: <strong className="text-cyan-300">{totalEnteredKills}</strong>
            {killRate > 0 ? ` (${totalEnteredKills * killRate} A from kills)` : ''}
          </p>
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
              <Badge variant="success">{creditingRows.length} Winner(s)</Badge>
              <Badge variant="warning">Total Release: {totalTokensToCredit} Tokens</Badge>
              {effectiveCollected > 0 && (
                <Badge variant="muted">
                  Collected: {effectiveCollected} • Owner Margin: {ownerProfitDelta >= 0 ? `+${ownerProfitDelta}` : ownerProfitDelta}
                </Badge>
              )}
            </div>
            <p className="text-slate-300">
              {releaseConfirmed
                ? 'Confirmation armed — click again to credit tokens strictly to these joined accounts!'
                : 'Verify kills & win amounts inside the fixed room slots above, then release.'}
            </p>
          </div>
          <Button
            type="button"
            disabled={submitting || creditingRows.length === 0}
            className={releaseConfirmed ? 'bg-emerald-600 text-white hover:bg-emerald-500' : ''}
            onClick={submitRelease}
          >
            {releaseConfirmed ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>{submitting ? 'Releasing...' : `CONFIRM RELEASE (${totalTokensToCredit})`}</span>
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

      {passcodeModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const cleanCode = passcodeInput.trim();
              if (!cleanCode) {
                setPasscodeModalError('Enter valid admin edit passcode.');
                return;
              }
              try {
                const verifyRes = await fetch('/api/v1/admin/matches/winners', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: 'verify_edit_passcode',
                    editPasscode: cleanCode,
                  }),
                });
                const verifyJson = await verifyRes.json().catch(() => null);
                if (!verifyRes.ok || !verifyJson?.verified) {
                  setPasscodeModalError(
                    verifyJson?.error || 'Incorrect passcode. Enter valid admin edit passcode.'
                  );
                  return;
                }
                setEditPasscodeUnlocked(cleanCode);
                setPasscodeModalError('');
                setPasscodeModalOpen(false);
                toast.success('Passcode verified — Win/Loss & Awards unlocked.');
              } catch {
                setPasscodeModalError('Could not verify passcode. Please retry.');
              }
            }}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-amber-400/50 bg-[#0b1122] p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 text-amber-300">
                  <KeyRound className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Unlock Declared Win/Loss Edit
                  </h3>
                  <p className="mt-1 text-xs text-slate-300">
                    Results have already been assigned once. Enter the admin edit passcode to modify.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPasscodeModalOpen(false)}
                className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="quick-declare-passcode" className="text-xs text-amber-200">
                Admin Edit Passcode *
              </Label>
              <Input
                id="quick-declare-passcode"
                type="password"
                inputMode="numeric"
                value={passcodeInput}
                onChange={(e) => {
                  setPasscodeInput(e.target.value);
                  if (passcodeModalError) setPasscodeModalError('');
                }}
                placeholder="Admin edit passcode"
                className="h-10 font-mono text-sm tracking-widest"
                autoFocus
              />
              {passcodeModalError && <p className="text-xs text-rose-400">{passcodeModalError}</p>}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
              <Button type="button" size="sm" variant="outline" onClick={() => setPasscodeModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" className="bg-amber-400 font-bold text-slate-950 hover:bg-amber-300">
                Verify &amp; Unlock
              </Button>
            </div>
          </form>
        </div>
      )}
    </Card>
  );
}
