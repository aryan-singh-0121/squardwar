'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  KeyRound,
  Lock,
  Minus,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trophy,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';
import { isTournamentPostStartLocked } from '@/lib/utilities/cn';
import { parseBrPayoutJson } from '@/lib/tournaments/br-json-payout';
import {
  computeSideWinnerSplits,
  type WinnerSplitPreset,
} from '@/lib/tournaments/prize-calculator';
import type { Tournament, TournamentStatus } from '@/types/database';

interface InspectParticipantRow {
  registrationId: string;
  teamId: string;
  teamName: string;
  seatNumber: number;
  side: 'A' | 'B';
  userId: string;
  username: string;
  fullName: string;
  playerIgn: string;
  playerUid: string;
  rosterPlayers?: Array<{ ign: string; uid: string }>;
  isUserPaused?: boolean;
  withdrawPaused?: boolean;
  paymentAmount: number;
  paymentCurrency: 'A' | 'AR' | null;
  paymentStatus: string;
  status: string;
  submittedAt: string;
}

interface InspectResponsePayload {
  tournament: Tournament;
  primaryMatch: {
    id: string;
    match_number: number;
    status: string;
    scheduled_at: string;
    room_release_at: string;
  } | null;
  roomSecret: {
    room_id: string;
    room_password: string;
    release_at: string;
  } | null;
  participants: InspectParticipantRow[];
  collection: {
    joinedCount: number;
    paidCount: number;
    totalCollected: number;
    aCollected: number;
    arCollected: number;
    sideACount: number;
    sideBCount: number;
  };
}

export function TournamentInspectConsole({
  tournamentId,
  onClose,
  onChanged,
}: {
  tournamentId: string;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<InspectResponsePayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Room ID / Password + release controls
  const [roomId, setRoomId] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [roomReleaseMode, setRoomReleaseMode] = useState<'now' | 'before_match'>('before_match');
  const [minutesBefore, setMinutesBefore] = useState(20);
  const [statusDraft, setStatusDraft] = useState<TournamentStatus>('registration_open');
  const [savingRoom, setSavingRoom] = useState(false);

  // Margin + Side / Player reward assignment
  const [ownerMarginPercent, setOwnerMarginPercent] = useState(4);
  const [killRate, setKillRate] = useState(0);
  const [splitPreset, setSplitPreset] = useState<WinnerSplitPreset>('side_a');
  const [rewardCurrency, setRewardCurrency] = useState<'A' | 'AR'>('A');
  const [editedRewards, setEditedRewards] = useState<Record<string, string>>({});
  const [editedKills, setEditedKills] = useState<Record<string, string>>({});
  const [brJsonInput, setBrJsonInput] = useState('');
  const [confirmReleaseOpen, setConfirmReleaseOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [pausingUserId, setPausingUserId] = useState<string | null>(null);
  const [walletEditTarget, setWalletEditTarget] = useState<InspectParticipantRow | null>(null);
  const [walletEditDir, setWalletEditDir] = useState<'credit' | 'debit'>('credit');
  const [walletEditCurrency, setWalletEditCurrency] = useState<'A' | 'AR'>('A');
  const [walletEditAmount, setWalletEditAmount] = useState('10');
  const [walletEditReason, setWalletEditReason] = useState('Match admin adjustment');
  const [walletEditBusy, setWalletEditBusy] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  const toggleJoinedPlayerPause = async (p: InspectParticipantRow) => {
    if (!p.userId) return;
    const nextPaused = !p.isUserPaused;
    setPausingUserId(p.userId);
    try {
      const res = await fetch('/api/v1/admin/players', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: p.userId,
          action: 'toggle_pause',
          isPaused: nextPaused,
          reason: nextPaused
            ? `Paused from match "${data?.tournament.title_en ?? tournamentId}"`
            : 'Resumed from match console',
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Could not update player pause state');
        return;
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              participants: prev.participants.map((row) =>
                row.userId === p.userId ? { ...row, isUserPaused: nextPaused } : row
              ),
            }
          : prev
      );
      toast.success(nextPaused ? `${p.playerIgn} paused` : `${p.playerIgn} resumed`);
    } finally {
      setPausingUserId(null);
    }
  };

  const submitInlineTokenAdjust = async () => {
    if (!walletEditTarget?.userId) return;
    const amt = Math.round(Number(walletEditAmount || 0));
    if (!Number.isFinite(amt) || amt < 1 || amt > 10_000) {
      toast.error('Enter amount between 1 and 10,000.');
      return;
    }
    setWalletEditBusy(true);
    try {
      const res = await fetch('/api/v1/admin/players', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: walletEditTarget.userId,
          action: 'adjust_tokens',
          direction: walletEditDir,
          tokenCurrency: walletEditCurrency,
          amount: amt,
          reason: walletEditReason.trim() || `Match console ${walletEditDir}`,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Token adjustment failed');
        return;
      }
      toast.success(
        `${walletEditDir === 'credit' ? '+' : '-'}${amt} ${walletEditCurrency} updated for ${walletEditTarget.playerIgn}!`
      );
      setWalletEditTarget(null);
    } finally {
      setWalletEditBusy(false);
    }
  };
  const [releasingTokens, setReleasingTokens] = useState(false);

  // Early start & cancellation state
  const [confirmStartOpen, setConfirmStartOpen] = useState(false);
  const [startingEarly, setStartingEarly] = useState(false);
  const [cancelReason, setCancelReason] = useState('Cancelled by Admin — full token refund issued');
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const applySplitPreset = useCallback(
    (
      preset: WinnerSplitPreset,
      participants: InspectParticipantRow[],
      entryFee: number,
      marginPct: number,
      totalPoolOverride?: number
    ) => {
      const result = computeSideWinnerSplits({
        participants: participants.map((p) => ({
          registrationId: p.registrationId,
          userId: p.userId,
          seatNumber: p.seatNumber,
          playerIgn: p.playerIgn,
          playerUid: p.playerUid,
          sideOverride: p.side,
        })),
        entryFee,
        ownerMarginPercent: marginPct,
        preset,
        totalPoolOverride,
      });

      const nextMap: Record<string, string> = {};
      for (const p of result.payouts) {
        nextMap[p.registrationId] = String(p.suggestedTokens);
      }
      setEditedRewards(nextMap);
      setSplitPreset(preset);
    },
    []
  );

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/v1/admin/tournaments/${encodeURIComponent(tournamentId)}/inspect`, {
        cache: 'no-store',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || 'Could not load tournament details.');
        return;
      }

      const payload = json as InspectResponsePayload;
      setData(payload);
      setStatusDraft(payload.tournament.status);
      setRoomId(payload.roomSecret?.room_id ?? '');
      setRoomPassword(payload.roomSecret?.room_password ?? '');

      const isReleased =
        payload.primaryMatch?.status === 'room_released' ||
        payload.primaryMatch?.status === 'live';
      setRoomReleaseMode(isReleased ? 'now' : 'before_match');

      if (payload.primaryMatch?.scheduled_at && payload.primaryMatch?.room_release_at) {
        const diffMins = Math.round(
          (new Date(payload.primaryMatch.scheduled_at).getTime() -
            new Date(payload.primaryMatch.room_release_at).getTime()) /
            60_000
        );
        if (diffMins >= 1 && diffMins <= 240) {
          setMinutesBefore(diffMins);
        }
      }

      const perKillRate = Math.max(0, Number(payload.tournament.per_kill_tokens ?? 0));
      setKillRate(perKillRate);
      setEditedKills({});

      const isBrMode =
        payload.tournament.game_mode === 'br_rank' || payload.tournament.game_mode === 'battle_royale';
      const defaultPreset: WinnerSplitPreset = isBrMode ? 'top_3_br' : 'side_a';

      if (perKillRate > 0 || isBrMode) {
        const zeroMap: Record<string, string> = {};
        for (const p of payload.participants) zeroMap[p.registrationId] = '0';
        setEditedRewards(zeroMap);
        setSplitPreset(defaultPreset);
      } else {
        applySplitPreset(
          defaultPreset,
          payload.participants,
          payload.tournament.entry_fee ?? 0,
          4,
          payload.collection.totalCollected > 0
            ? payload.collection.totalCollected
            : payload.participants.length * (payload.tournament.entry_fee ?? 0)
        );
      }
    } catch {
      setErrorMsg('Network error loading tournament details.');
    } finally {
      setLoading(false);
    }
  }, [applySplitPreset, tournamentId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadDetails();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadDetails]);

  const effectiveCollected = useMemo(() => {
    if (!data) return 0;
    return data.collection.totalCollected > 0
      ? data.collection.totalCollected
      : data.participants.length * Math.max(0, data.tournament.entry_fee ?? 0);
  }, [data]);

  const marginSummary = useMemo(() => {
    const margin = Math.min(30, Math.max(0, ownerMarginPercent));
    const ownerTokens = Math.round((effectiveCollected * margin) / 100);
    const distributable = Math.max(0, effectiveCollected - ownerTokens);
    const assignedTotal = Object.values(editedRewards).reduce((sum, raw) => {
      const n = Math.max(0, Math.round(Number(raw || 0)));
      return Number.isFinite(n) ? sum + n : sum;
    }, 0);
    return {
      margin,
      ownerTokens,
      distributable,
      assignedTotal,
      adminDelta: effectiveCollected - assignedTotal,
    };
  }, [effectiveCollected, ownerMarginPercent, editedRewards]);

  const handleSaveRoomAndStatus = async (overrideMode?: 'now' | 'before_match') => {
    if (!data) return;
    const modeToUse = overrideMode ?? roomReleaseMode;
    if ((modeToUse === 'now' || roomId || roomPassword) && (!roomId.trim() || !roomPassword.trim())) {
      toast.error('Enter both Room ID and Room Password before saving or sending.');
      return;
    }

    setSavingRoom(true);
    try {
      const res = await fetch(`/api/v1/admin/tournaments/${encodeURIComponent(tournamentId)}/inspect`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId: roomId.trim(),
          roomPassword: roomPassword.trim(),
          roomReleaseMode: modeToUse,
          roomReleaseMinutesBefore: minutesBefore,
          status: statusDraft,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Could not save room settings');
        return;
      }

      if (json.roomReleasedNow) {
        toast.success(
          `Room ID & Password sent live! ${json.notifiedCount ?? 0} joined player(s) notified.`
        );
      } else {
        toast.success(
          `Saved! Room auto-releases ${minutesBefore} min before match start.`
        );
      }
      await loadDetails();
      onChanged?.();
    } finally {
      setSavingRoom(false);
    }
  };

  const winnerCandidates = useMemo(() => {
    if (!data) return [];
    return data.participants
      .map((p) => {
        const tokens = Math.max(0, Math.round(Number(editedRewards[p.registrationId] ?? 0)));
        const kills = Math.max(0, Math.min(200, Math.round(Number(editedKills[p.registrationId] ?? 0))));
        return { ...p, tokens, kills };
      })
      .filter((p) => (p.tokens > 0 || p.kills > 0) && Boolean(p.userId))
      .sort((a, b) => b.tokens - a.tokens || b.kills - a.kills || a.seatNumber - b.seatNumber)
      .map((p, idx) => ({
        rank: idx + 1,
        seatNumber: p.seatNumber,
        kills: p.kills,
        userId: p.userId,
        playerIgn: p.playerIgn,
        playerUid: p.playerUid,
        tokens: p.tokens,
        tokenCurrency: rewardCurrency,
        side: p.side,
      }));
  }, [data, editedRewards, editedKills, rewardCurrency]);

  const creditingCandidates = useMemo(
    () => winnerCandidates.filter((w) => w.tokens > 0),
    [winnerCandidates]
  );

  const handleReleaseWinners = async () => {
    if (!data || creditingCandidates.length === 0) {
      toast.error('Assign positive winning tokens (or Kills) to at least 1 entered player.');
      return;
    }

    setReleasingTokens(true);
    try {
      const res = await fetch('/api/v1/admin/matches/winners', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: data.tournament.id,
          matchId: data.primaryMatch?.id ?? null,
          markCompleted: true,
          note: `Match Payout (${marginSummary.margin}% Owner Margin • Total ${marginSummary.assignedTotal} ${rewardCurrency})`,
          winners: winnerCandidates.map((w) => ({
            rank: w.rank,
            seatNumber: w.seatNumber,
            kills: w.kills,
            userId: w.userId,
            playerIgn: w.playerIgn,
            playerUid: w.playerUid,
            tokens: w.tokens,
            tokenCurrency: w.tokenCurrency,
          })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Could not release winning tokens');
        return;
      }

      toast.success(
        `Released ${json.totalCredited ?? marginSummary.assignedTotal} ${rewardCurrency} Tokens to ${creditingCandidates.length} player(s)!`
      );
      setConfirmReleaseOpen(false);
      await loadDetails();
      onChanged?.();
    } finally {
      setReleasingTokens(false);
    }
  };

  const handleStartEarlyNow = async () => {
    if (!data) return;
    setStartingEarly(true);
    try {
      const res = await fetch(`/api/v1/admin/tournaments/${encodeURIComponent(tournamentId)}/inspect`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'start_now' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Could not start match');
        return;
      }
      toast.success(
        `Match started live! Countdown set to 00h 00m${json.notifiedCount ? ` • ${json.notifiedCount} players notified` : ''}.`
      );
      setConfirmStartOpen(false);
      await loadDetails();
      onChanged?.();
    } finally {
      setStartingEarly(false);
    }
  };

  const handleCancelAndRefund = async () => {
    if (!data) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/v1/admin/tournaments/${encodeURIComponent(tournamentId)}/inspect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: cancelReason.trim() || 'Match cancelled by Admin' }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(json.error || 'Could not cancel and refund match');
        return;
      }

      toast.success(
        `Match cancelled! ${json.refundedCount ?? 0} player(s) refunded (${json.totalRefunded ?? 0} tokens returned).`
      );
      setConfirmCancelOpen(false);
      await loadDetails();
      onChanged?.();
    } finally {
      setCancelling(false);
    }
  };

  const copyText = (value: string, label: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    toast.success(`${label} copied`);
  };

  return (
    <div className="rounded-2xl border border-amber-500/40 bg-slate-950/95 p-4 shadow-[0_24px_60px_rgba(0,0,0,0.65)] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warning">LIVE MATCH CONSOLE</Badge>
            {data && (
              <Badge variant={data.tournament.status === 'cancelled' ? 'danger' : data.tournament.status === 'completed' ? 'success' : 'default'}>
                {data.tournament.status}
              </Badge>
            )}
          </div>
          <h3 className="mt-1.5 font-display text-xl font-bold text-white">
            {data ? data.tournament.title_en : 'Loading Match Details...'}
          </h3>
          {data && (
            <p className="mt-0.5 text-xs text-slate-400">
              {data.tournament.mode.toUpperCase()} • {data.tournament.game_mode.toUpperCase()} • {data.tournament.map} •{' '}
              {data.collection.joinedCount}/{data.tournament.maximum_slots} Joined • Entry {data.tournament.entry_fee} Tokens
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => void loadDetails()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onClose}>
            <X className="h-4 w-4" />
            Close
          </Button>
        </div>
      </div>

      {errorMsg && (
        <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {loading && !data ? (
        <div className="py-10 text-center text-sm text-slate-400">
          Loading entered players, FF UIDs, room secrets, and wallet collection...
        </div>
      ) : data ? (
        (() => {
          const isPostStartLocked = isTournamentPostStartLocked(data.tournament, nowMs);
          const isFinished =
            data.tournament.status === 'completed' || data.tournament.status === 'cancelled';
          const isBr46Or48 =
            data.tournament.game_mode === 'br_rank' ||
            data.tournament.game_mode === 'battle_royale' ||
            (data.tournament.maximum_slots ?? 0) >= 12 ||
            killRate > 0;
          const defaultSingleWin = Math.max(
            1,
            Math.round(
              marginSummary.distributable > 0
                ? marginSummary.distributable / Math.max(1, data.participants.length <= 2 ? 1 : 2)
                : data.tournament.winning_prize_tokens || 50
            )
          );

          return (
        <div className="mt-5 space-y-6">
          {isPostStartLocked && !isFinished ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
              <Lock className="h-4 w-4 shrink-0 text-amber-300" />
              <span>
                <strong>Match Live (8m+ Elapsed):</strong> Room ID/Password, Entry Fee, Tournament Pause &amp; Cancel are locked. Manage joined players below (Win/Loss, {isBr46Or48 ? 'Kills, ' : ''}Pause Player, Edit Token).
              </span>
            </div>
          ) : !isFinished ? (
          /* Room ID, Password & Release Timing Controls (hidden 8m+ post-start) */
          <div className="rounded-xl border border-amber-500/30 bg-slate-900/70 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-amber-400" />
                <p className="text-sm font-semibold text-white">Room ID, Password & Release Schedule</p>
              </div>
              <select
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value as TournamentStatus)}
                className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
              >
                <option value="registration_open">registration_open (Accepting Players)</option>
                <option value="published">published (Upcoming)</option>
                <option value="live">live (Match In Progress)</option>
                <option value="registration_closed">registration_closed (Ended / Locked)</option>
                <option value="completed">completed</option>
                <option value="cancelled">cancelled</option>
                <option value="draft">draft</option>
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label className="text-xs text-slate-300">Room ID</Label>
                <Input
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  placeholder="Enter Free Fire Room ID"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-slate-300">Room Password</Label>
                <Input
                  value={roomPassword}
                  onChange={(e) => setRoomPassword(e.target.value)}
                  placeholder="Enter Room Password"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-slate-300">Delivery Mode</Label>
                <select
                  value={roomReleaseMode}
                  onChange={(e) => setRoomReleaseMode(e.target.value as 'now' | 'before_match')}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 text-sm text-white"
                >
                  <option value="now">Send Directly Now (Notify Joined)</option>
                  <option value="before_match">Auto-Send Before Match Start</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-slate-300">
                  {roomReleaseMode === 'before_match' ? 'Minutes Before Match' : 'Immediate Push'}
                </Label>
                {roomReleaseMode === 'before_match' ? (
                  <select
                    value={String(minutesBefore)}
                    onChange={(e) => setMinutesBefore(Number(e.target.value))}
                    className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 text-sm text-white"
                  >
                    <option value="5">5 min before start</option>
                    <option value="10">10 min before start</option>
                    <option value="15">15 min before start</option>
                    <option value="20">20 min before start</option>
                    <option value="30">30 min before start</option>
                    <option value="60">60 min before start</option>
                  </select>
                ) : (
                  <div className="flex h-10 items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300">
                    <Clock className="h-3.5 w-3.5" />
                    Unlocks immediately on player page
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSaveRoomAndStatus()}
                disabled={savingRoom}
              >
                {savingRoom ? 'Saving...' : 'Save Room & Schedule'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void handleSaveRoomAndStatus('now')}
                disabled={savingRoom}
              >
                <Send className="h-3.5 w-3.5" />
                Send Room ID & Password Now
              </Button>
              {data.tournament.status !== 'live' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirmStartOpen(true)}
                  disabled={startingEarly}
                  className="border-emerald-500/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                >
                  <Play className="h-3.5 w-3.5 text-emerald-300" />
                  Start Match Now
                </Button>
              )}
            </div>
          </div>
          ) : null}

          {/* Collection, Margin Auto-Fill & Editable Player Winning Tokens */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Coins className="h-4 w-4 text-emerald-400" />
                <div>
                  <p className="text-sm font-semibold text-white">
                    Entered Players ({data.participants.length}) & Winning Token Assignment
                  </p>
                  <p className="text-xs text-slate-400">
                    Collected: <strong className="text-white">{effectiveCollected}</strong> • Owner Margin{' '}
                    <strong className="text-emerald-300">{marginSummary.margin}% (+{marginSummary.ownerTokens})</strong> • Player Pool{' '}
                    <strong className="text-amber-300">{marginSummary.distributable} Tokens</strong>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Label className="text-xs text-cyan-300">A/Kill</Label>
                <Input
                  type="number"
                  min={0}
                  max={1000}
                  value={killRate}
                  onChange={(e) => setKillRate(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                  className="h-8 w-16 text-center text-xs font-mono text-cyan-200"
                />
                <Label className="text-xs text-slate-300">Admin Margin %</Label>
                <Input
                  type="number"
                  min={0}
                  max={30}
                  value={ownerMarginPercent}
                  onChange={(e) => {
                    const nextM = Math.min(30, Math.max(0, Number(e.target.value || 0)));
                    setOwnerMarginPercent(nextM);
                    applySplitPreset(splitPreset, data.participants, data.tournament.entry_fee ?? 0, nextM, effectiveCollected);
                  }}
                  className="h-8 w-20 text-center text-xs"
                />
                <select
                  value={rewardCurrency}
                  onChange={(e) => setRewardCurrency(e.target.value as 'A' | 'AR')}
                  className="h-8 rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs text-white"
                >
                  <option value="A">A Tokens (Withdrawable)</option>
                  <option value="AR">AR Tokens (Bonus)</option>
                </select>
              </div>
            </div>

            {/* Quick Side / Rank Auto-Fill Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                Auto-Fill Rewards:
              </span>
              {!isBr46Or48 && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant={splitPreset === 'side_a' ? 'default' : 'outline'}
                    onClick={() => applySplitPreset('side_a', data.participants, data.tournament.entry_fee ?? 0, ownerMarginPercent, effectiveCollected)}
                  >
                    Team A (Side 1) Won ({data.collection.sideACount})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={splitPreset === 'side_b' ? 'default' : 'outline'}
                    onClick={() => applySplitPreset('side_b', data.participants, data.tournament.entry_fee ?? 0, ownerMarginPercent, effectiveCollected)}
                  >
                    Team B (Side 2) Won ({data.collection.sideBCount})
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="sm"
                variant={splitPreset === 'top_3_br' ? 'default' : 'outline'}
                onClick={() => applySplitPreset('top_3_br', data.participants, data.tournament.entry_fee ?? 0, ownerMarginPercent, effectiveCollected)}
              >
                Top 3 Split (50/30/20)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const nextMap: Record<string, string> = {};
                  for (const p of data.participants) {
                    const k = Math.max(0, Math.round(Number(editedKills[p.registrationId] ?? 0)));
                    nextMap[p.registrationId] = String(k * Math.max(0, killRate));
                  }
                  setEditedRewards(nextMap);
                }}
              >
                Kills &times; Rate Only
              </Button>
            </div>

            {isBr46Or48 && (
              <div className="space-y-2.5 rounded-xl border border-cyan-500/30 bg-slate-950/80 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-cyan-200">
                    48P JSON Kills &amp; Prize Auto-Assign (match by UID, Seat #, or IGN)
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const sample = (data.participants.length > 0 ? data.participants.slice(0, 3) : [
                        { playerUid: '2579249340', seatNumber: 1 },
                        { playerUid: '2579249341', seatNumber: 2 },
                      ]).map((p, i) => ({
                        uid: p.playerUid || undefined,
                        seat: p.seatNumber,
                        kills: Math.max(1, 3 - i),
                        ...(killRate > 0 ? {} : { prize: (3 - i) * 15 }),
                      }));
                      setBrJsonInput(JSON.stringify(sample, null, 2));
                    }}
                  >
                    Sample JSON
                  </Button>
                </div>
                <Textarea
                  value={brJsonInput}
                  onChange={(e) => setBrJsonInput(e.target.value)}
                  rows={3}
                  placeholder='[{"uid": "2579249340", "kills": 4}, {"seat": 2, "kills": 2, "prize": 50}]'
                  className="font-mono text-xs"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={data.participants.length === 0}
                    onClick={() => {
                      const res = parseBrPayoutJson(brJsonInput, data.participants, killRate);
                      if (!res.ok) {
                        toast.error(res.error);
                        return;
                      }
                      setEditedKills((prev) => {
                        const next = { ...prev };
                        for (const item of res.matched) next[item.registrationId] = String(item.kills);
                        return next;
                      });
                      setEditedRewards((prev) => {
                        const next = { ...prev };
                        for (const item of res.matched) next[item.registrationId] = String(item.rewardTokens);
                        return next;
                      });
                      toast.success(
                        `Auto-assigned kills & prize for ${res.matched.length} player(s)${
                          res.unmatchedCount > 0 ? ` (${res.unmatchedCount} unmatched)` : ''
                        }.`
                      );
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    Auto-Assign Kills &amp; Prize
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={creditingCandidates.length === 0 || data.tournament.status === 'cancelled'}
                    onClick={() => setConfirmReleaseOpen(true)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Confirm Reward &amp; Credit ({marginSummary.assignedTotal} {rewardCurrency})
                  </Button>
                </div>
              </div>
            )}

            {/* Fixed 2-Column Numbered Free Fire Room Slots: [1] | [2], [3] | [4], ... strictly for joined players */}
            {data.participants.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-sm text-slate-400">
                <Users className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                No players have joined this tournament yet.
              </div>
            ) : (
              <div className="grid max-h-[440px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 md:grid-cols-2">
                {Array.from({ length: Math.max(2, data.tournament.maximum_slots ?? data.participants.length) }, (_, idx) => {
                  const seatNo = idx + 1;
                  const p = data.participants.find((item) => item.seatNumber === seatNo) ?? null;
                  if (!p) {
                    return (
                      <div
                        key={`inspect-empty-${seatNo}`}
                        className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-slate-950/50 px-3 py-2.5 opacity-55"
                      >
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-700 bg-slate-900 font-mono text-xs font-bold text-slate-400">
                            {seatNo}
                          </span>
                          <span className="text-xs text-slate-500">Empty Slot</span>
                        </div>
                        {!isBr46Or48 && (
                          <span className="font-mono text-[10px] text-slate-600">
                            Side {seatNo % 2 === 1 ? 'A' : 'B'}
                          </span>
                        )}
                      </div>
                    );
                  }

                  const currKills = Math.max(0, Math.round(Number(editedKills[p.registrationId] ?? 0)));
                  const currTokens = Math.max(0, Math.round(Number(editedRewards[p.registrationId] ?? 0)));
                  const isWinMarked = currTokens > 0;
                  const isEditingThisWallet = walletEditTarget?.registrationId === p.registrationId;

                  const setKillsCount = (nextK: number) => {
                    const bounded = Math.max(0, Math.min(200, nextK));
                    const prevK = currKills;
                    setEditedKills((prev) => ({ ...prev, [p.registrationId]: String(bounded) }));
                    if (killRate > 0) {
                      const nextT = Math.max(0, Math.min(10000, currTokens + (bounded - prevK) * killRate));
                      setEditedRewards((prev) => ({ ...prev, [p.registrationId]: String(nextT) }));
                    }
                  };

                  return (
                    <div
                      key={p.registrationId}
                      className={`space-y-2.5 rounded-xl border px-3 py-2.5 ${
                        p.isUserPaused
                          ? 'border-amber-500/50 bg-amber-950/15'
                          : isWinMarked
                            ? 'border-emerald-500/45 bg-emerald-950/15'
                            : 'border-slate-800 bg-slate-950/85'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex h-7 w-7 items-center justify-center rounded border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-black text-amber-300">
                              {seatNo}
                            </span>
                            <Badge variant={p.side === 'A' ? 'default' : 'purple'}>
                              Side {p.side}
                            </Badge>
                            <span className="truncate font-semibold text-white text-sm">{p.playerIgn}</span>
                            {p.rosterPlayers && p.rosterPlayers.length > 1 && (
                              <Badge variant="warning" className="text-[10px]">
                                {p.rosterPlayers.length}P Team
                              </Badge>
                            )}
                            {p.isUserPaused && (
                              <Badge variant="danger" className="text-[10px]">
                                Paused
                              </Badge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400">
                            <button
                              type="button"
                              onClick={() => copyText(p.playerUid, 'FF UID')}
                              className="inline-flex items-center gap-1 font-mono text-cyan-300 hover:underline"
                            >
                              UID: {p.playerUid}
                              <Copy className="h-3 w-3" />
                            </button>
                            <span>@{p.username}</span>
                            <span>
                              Paid: <strong className="text-slate-200">{p.paymentAmount}</strong>
                            </span>
                          </div>
                        </div>

                        {/* Quick Win / Loss Award Toggle */}
                        <div className="flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              const killBase = killRate > 0 ? currKills * killRate : 0;
                              const nextWinAmt = currTokens > 0 ? currTokens : Math.max(killBase, defaultSingleWin);
                              setEditedRewards((prev) => ({ ...prev, [p.registrationId]: String(nextWinAmt) }));
                            }}
                            className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-bold transition ${
                              isWinMarked
                                ? 'bg-emerald-500 text-slate-950'
                                : 'text-slate-300 hover:text-emerald-300'
                            }`}
                          >
                            Win
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditedRewards((prev) => ({ ...prev, [p.registrationId]: '0' }))
                            }
                            className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-bold transition ${
                              !isWinMarked
                                ? 'bg-rose-500/25 text-rose-200'
                                : 'text-slate-400 hover:text-rose-300'
                            }`}
                          >
                            Loss
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!p.userId || pausingUserId === p.userId}
                            onClick={() => void toggleJoinedPlayerPause(p)}
                            className="h-7 px-2 text-[11px]"
                          >
                            {p.isUserPaused ? (
                              <>
                                <PlayCircle className="h-3 w-3 text-emerald-300" /> Resume
                              </>
                            ) : (
                              <>
                                <PauseCircle className="h-3 w-3 text-amber-300" /> Pause
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!p.userId}
                            onClick={() =>
                              setWalletEditTarget(isEditingThisWallet ? null : p)
                            }
                            className="h-7 px-2 text-[11px]"
                          >
                            <Wallet className="h-3 w-3 text-cyan-300" /> Edit Token
                          </Button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {isBr46Or48 && (
                            <div className="flex items-center gap-1">
                              <Label className="text-[11px] text-cyan-300">Kills:</Label>
                              <button
                                type="button"
                                onClick={() => setKillsCount(currKills - 1)}
                                className="inline-flex h-7 w-6 cursor-pointer items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                                aria-label="Decrease kills"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <Input
                                type="number"
                                min={0}
                                max={200}
                                value={editedKills[p.registrationId] ?? '0'}
                                onChange={(e) => setKillsCount(Math.round(Number(e.target.value) || 0))}
                                className="h-7 w-12 px-1 text-center font-mono text-xs font-bold text-cyan-200"
                              />
                              <button
                                type="button"
                                onClick={() => setKillsCount(currKills + 1)}
                                className="inline-flex h-7 w-6 cursor-pointer items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                                aria-label="Increase kills"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          )}

                          <div className="flex items-center gap-1.5">
                            <Label className="text-[11px] text-slate-400">Award:</Label>
                            <Input
                              type="number"
                              min={0}
                              max={10000}
                              value={editedRewards[p.registrationId] ?? '0'}
                              onChange={(e) =>
                                setEditedRewards((prev) => ({
                                  ...prev,
                                  [p.registrationId]: e.target.value,
                                }))
                              }
                              className="h-7 w-20 text-right font-mono text-xs font-bold text-emerald-300"
                            />
                            <span className="text-[11px] font-semibold text-slate-400">{rewardCurrency}</span>
                          </div>
                        </div>
                      </div>

                      {isEditingThisWallet && (
                        <div className="grid grid-cols-12 items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-slate-900/95 p-2">
                          <select
                            value={walletEditDir}
                            onChange={(e) => setWalletEditDir(e.target.value === 'debit' ? 'debit' : 'credit')}
                            className="col-span-3 h-7 rounded border border-slate-700 bg-slate-950 px-1.5 text-[11px] font-bold text-white"
                          >
                            <option value="credit">+ Add</option>
                            <option value="debit">- Deduct</option>
                          </select>
                          <Input
                            type="number"
                            min={1}
                            max={10000}
                            value={walletEditAmount}
                            onChange={(e) => setWalletEditAmount(e.target.value)}
                            className="col-span-3 h-7 px-2 text-center font-mono text-xs"
                            placeholder="Amt"
                          />
                          <select
                            value={walletEditCurrency}
                            onChange={(e) => setWalletEditCurrency(e.target.value === 'AR' ? 'AR' : 'A')}
                            className="col-span-2 h-7 rounded border border-slate-700 bg-slate-950 px-1 text-[11px] font-bold text-amber-300"
                          >
                            <option value="A">A</option>
                            <option value="AR">AR</option>
                          </select>
                          <Input
                            value={walletEditReason}
                            onChange={(e) => setWalletEditReason(e.target.value)}
                            className="col-span-4 h-7 px-2 text-[11px]"
                            placeholder="Reason"
                          />
                          <div className="col-span-12 flex justify-end gap-1.5 pt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setWalletEditTarget(null)}
                              className="h-7 px-2 text-[11px]"
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={walletEditBusy}
                              onClick={() => void submitInlineTokenAdjust()}
                              className="h-7 px-2.5 text-[11px]"
                            >
                              {walletEditBusy ? 'Saving...' : 'Apply Wallet'}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
              <div className="text-xs text-slate-300">
                Releasing <strong className="text-emerald-300">{marginSummary.assignedTotal} {rewardCurrency}</strong> across{' '}
                <strong>{creditingCandidates.length}</strong> player(s) • Owner Benefit:{' '}
                <strong className={marginSummary.adminDelta >= 0 ? 'text-amber-300' : 'text-red-300'}>
                  {marginSummary.adminDelta >= 0 ? `+${marginSummary.adminDelta}` : marginSummary.adminDelta} Tokens
                </strong>
              </div>
              <Button
                type="button"
                onClick={() => setConfirmReleaseOpen(true)}
                disabled={creditingCandidates.length === 0 || data.tournament.status === 'cancelled'}
              >
                <Trophy className="h-4 w-4" />
                Release Winning Tokens
              </Button>
            </div>
          </div>

          {/* Cancel Match & Auto Refund Section (hidden 8m+ post-start) */}
          {!isPostStartLocked && !isFinished && (
            <div className="rounded-xl border border-red-500/30 bg-red-950/15 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 flex-1 min-w-[220px]">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-red-200">
                  <ShieldAlert className="h-4 w-4 text-red-400" />
                  Cancel Match & Auto-Refund All Entered Players
                </p>
                <Input
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Cancellation reason shown in refund notification"
                  className="h-8 text-xs"
                />
              </div>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => setConfirmCancelOpen(true)}
              >
                <XCircle className="h-4 w-4" />
                Cancel Match & Refund ({data.collection.totalCollected} Tokens)
              </Button>
            </div>
          )}

          {isFinished && data.tournament.status === 'completed' && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              Match marked completed. Deleting a completed match will never claw back winner payouts.
            </div>
          )}
        </div>
          );
        })()
      ) : null}

      <ConfirmActionDialog
        open={confirmReleaseOpen}
        title="Release Winning Tokens & Complete Match?"
        description={`This will credit ${marginSummary.assignedTotal} ${rewardCurrency} Tokens to ${creditingCandidates.length} selected player(s) (with 10,000 cap protection & duplicate-payout lock) and mark "${data?.tournament.title_en}" completed.`}
        confirmLabel="Confirm & Release Tokens"
        busy={releasingTokens}
        onCancel={() => setConfirmReleaseOpen(false)}
        onConfirm={() => void handleReleaseWinners()}
      />

      <ConfirmActionDialog
        open={confirmStartOpen}
        title="Start Match Now?"
        description={`This will immediately drop "${data?.tournament.title_en}" countdown to 00h 00m, close registrations, mark status LIVE, and push Room credentials to joined players if saved.`}
        confirmLabel="Confirm & Start Match"
        variant="primary"
        busy={startingEarly}
        onCancel={() => setConfirmStartOpen(false)}
        onConfirm={() => void handleStartEarlyNow()}
      />

      <ConfirmActionDialog
        open={confirmCancelOpen}
        title="Cancel Match & Refund Every Player?"
        description={`Every paid player in "${data?.tournament.title_en}" (${data?.collection.paidCount ?? 0} paid entries totaling ${data?.collection.totalCollected ?? 0} Tokens) will receive an automatic idempotent A/AR token refund in their Wallet plus a push notification.`}
        confirmLabel="Cancel Match & Refund All"
        variant="danger"
        busy={cancelling}
        onCancel={() => setConfirmCancelOpen(false)}
        onConfirm={() => void handleCancelAndRefund()}
      />
    </div>
  );
}
