'use client';

/**
 * File: src/components/admin/tournament-inspect-console.tsx
 * Kya Kam Hai (Job): Admin Console component (tournament-inspect-console) managing tournament/match/player/finance operations.
 * Controls Features: Passcode-protected (922915) post-award winner/token edits, Dual-Token (A win / AR entry) balance & rules, Encrypted Custom Room ID & Password reveal.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TournamentInspectConsole.
 * Endpoints: /api/v1/admin/players, /api/v1/admin/tournaments/, /api/v1/admin/matches/winners.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Check,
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
  Unlock,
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
  distributePoolAcrossWinners,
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
  declaredOutcome?: 'win' | 'loss' | null;
  declaredTokens?: number | null;
  declaredKills?: number | null;
  declaredLocked?: boolean;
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
  hasDeclaredResults?: boolean;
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
  const [editPasscodeUnlocked, setEditPasscodeUnlocked] = useState('');
  const [passcodePromptOpen, setPasscodePromptOpen] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState('');
  const [releaseMarkCompleted, setReleaseMarkCompleted] = useState(true);
  const [releasePasscodeInput, setReleasePasscodeInput] = useState('');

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
      const anyDeclared =
        Boolean(payload.hasDeclaredResults) ||
        payload.participants.some((p) => p.declaredLocked);

      if (anyDeclared) {
        const declaredMap: Record<string, string> = {};
        const killsMap: Record<string, string> = {};
        for (const p of payload.participants) {
          declaredMap[p.registrationId] = String(Math.max(0, p.declaredTokens ?? 0));
          killsMap[p.registrationId] = String(Math.max(0, p.declaredKills ?? 0));
        }
        setEditedRewards(declaredMap);
        setEditedKills(killsMap);
      } else {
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
      }
      setEditPasscodeUnlocked('');
      setPasscodeInput('');
      setReleasePasscodeInput('');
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
      .filter((p) => Boolean(p.userId))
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

  const losingCandidates = useMemo(
    () => winnerCandidates.filter((w) => w.tokens === 0),
    [winnerCandidates]
  );

  const hasDeclaredMatchLock = useMemo(() => {
    if (!data) return false;
    return (
      Boolean(data.hasDeclaredResults) ||
      data.participants.some((p) => p.declaredLocked)
    );
  }, [data]);

  const isEditingLocked = hasDeclaredMatchLock && !editPasscodeUnlocked;

  const requestPasscodeUnlock = () => {
    setPasscodeInput('');
    setPasscodeError('');
    setPasscodePromptOpen(true);
  };

  const handleConfirmPasscodeUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = passcodeInput.trim();
    if (!cleanCode) {
      setPasscodeError('Enter valid admin edit passcode.');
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
        setPasscodeError(verifyJson?.error || 'Incorrect passcode. Enter valid admin edit passcode.');
        return;
      }
      setEditPasscodeUnlocked(cleanCode);
      setReleasePasscodeInput(cleanCode);
      setPasscodePromptOpen(false);
      setPasscodeError('');
      toast.success('Passcode verified — Win/Loss & Awards unlocked for editing.');
    } catch {
      setPasscodeError('Could not verify passcode. Please retry.');
    }
  };

  const handleReleaseWinners = async () => {
    if (!data || creditingCandidates.length === 0) {
      toast.error('Assign positive winning tokens (or Kills) to at least 1 entered player.');
      return;
    }

    const activePasscode = editPasscodeUnlocked || releasePasscodeInput.trim();
    if (hasDeclaredMatchLock && !activePasscode) {
      toast.error('Enter admin edit passcode to update already-declared results.');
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
          markCompleted: releaseMarkCompleted,
          editPasscode: hasDeclaredMatchLock ? activePasscode : undefined,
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
        hasDeclaredMatchLock
          ? `Updated declared Win/Loss & payout (${marginSummary.assignedTotal} ${rewardCurrency})!`
          : `Released ${marginSummary.assignedTotal} ${rewardCurrency} Tokens to ${creditingCandidates.length} player(s)!`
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
          const targetDistributablePool =
            marginSummary.distributable > 0
              ? marginSummary.distributable
              : Math.max(0, data.tournament.winning_prize_tokens ?? 0);
          const defaultSingleWin = Math.max(
            1,
            Math.round(
              targetDistributablePool > 0
                ? targetDistributablePool / Math.max(1, data.participants.length <= 2 ? 1 : 2)
                : 50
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
                className="h-8 shrink-0 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs text-white"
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
          <div className="rounded-xl border border-slate-800 bg-slate-900/65 p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-400/35 bg-emerald-500/15 text-emerald-300">
                  <Coins className="h-4 w-4" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-white">
                      Entered Players ({data.participants.length}) &amp; Win/Loss Assignment
                    </p>
                    {hasDeclaredMatchLock && (
                      <Badge variant={isEditingLocked ? 'success' : 'warning'} className="gap-1">
                        {isEditingLocked ? (
                          <>
                            <Check className="h-3 w-3" /> Declared &amp; Locked
                          </>
                        ) : (
                          <>
                            <Unlock className="h-3 w-3" /> Passcode Unlocked
                          </>
                        )}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Collected: <strong className="text-white">{effectiveCollected}</strong> &bull; Margin{' '}
                    <strong className="text-emerald-300">{marginSummary.margin}% (+{marginSummary.ownerTokens})</strong> &bull; Pool{' '}
                    <strong className="text-amber-300">{marginSummary.distributable} Tokens</strong>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {hasDeclaredMatchLock && (
                  <Button
                    type="button"
                    size="sm"
                    variant={isEditingLocked ? 'outline' : 'secondary'}
                    onClick={() => {
                      if (isEditingLocked) {
                        requestPasscodeUnlock();
                      } else {
                        setEditPasscodeUnlocked('');
                        toast.info('Win/Loss & Awards locked again.');
                      }
                    }}
                    className="h-8 shrink-0 whitespace-nowrap border-amber-400/45 bg-amber-500/10 px-2.5 text-xs text-amber-200 hover:bg-amber-500/20"
                  >
                    {isEditingLocked ? (
                      <>
                        <KeyRound className="h-3.5 w-3.5" /> Unlock Edit (Passcode)
                      </>
                    ) : (
                      <>
                        <Lock className="h-3.5 w-3.5" /> Lock Results
                      </>
                    )}
                  </Button>
                )}
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/75 px-2.5 py-1">
                  <Label className="whitespace-nowrap text-[11px] font-semibold text-cyan-300">A/Kill</Label>
                  <Input
                    type="number"
                    min={0}
                    max={1000}
                    disabled={isEditingLocked}
                    value={killRate}
                    onChange={(e) => setKillRate(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                    className="h-7 w-14 border-slate-700 bg-slate-900 px-1 text-center font-mono text-xs text-cyan-200"
                  />
                </div>
                <div className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/75 px-2.5 py-1">
                  <Label className="whitespace-nowrap text-[11px] font-semibold text-slate-300">Margin %</Label>
                  <Input
                    type="number"
                    min={0}
                    max={30}
                    disabled={isEditingLocked}
                    value={ownerMarginPercent}
                    onChange={(e) => {
                      const nextM = Math.min(30, Math.max(0, Number(e.target.value || 0)));
                      setOwnerMarginPercent(nextM);
                      applySplitPreset(splitPreset, data.participants, data.tournament.entry_fee ?? 0, nextM, effectiveCollected);
                    }}
                    className="h-7 w-14 border-slate-700 bg-slate-900 px-1 text-center font-mono text-xs"
                  />
                </div>
                <select
                  aria-label="Reward Token Currency"
                  disabled={isEditingLocked}
                  value={rewardCurrency}
                  onChange={(e) => setRewardCurrency(e.target.value as 'A' | 'AR')}
                  className="h-9 min-w-[136px] shrink-0 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-3 text-xs font-semibold text-white"
                >
                  <option value="A">A Tokens (Cashout)</option>
                  <option value="AR">AR Tokens (Bonus)</option>
                </select>
              </div>
            </div>

            {/* Live Tournament Financial & Lobby Analysis Cards */}
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Lobby Slots
                </p>
                <p className="mt-1 font-mono text-base font-bold text-white">
                  {data.collection.joinedCount} / {data.tournament.maximum_slots}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Side A: {data.collection.sideACount} &bull; Side B: {data.collection.sideBCount}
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
                  A: {data.collection.aCollected} &bull; AR: {data.collection.arCollected}
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  Target Pool ({marginSummary.margin}% Margin)
                </p>
                <p className="mt-1 font-mono text-base font-bold text-amber-200">
                  {targetDistributablePool} Tokens
                </p>
                <p className="mt-0.5 text-[11px] text-amber-200/80">
                  Owner Cut: +{marginSummary.ownerTokens} &bull; Fee {data.tournament.entry_fee}
                </p>
              </div>
              <div
                className={`rounded-xl border p-3 ${
                  marginSummary.adminDelta >= 0
                    ? 'border-emerald-500/30 bg-emerald-950/20'
                    : 'border-rose-500/45 bg-rose-950/25'
                }`}
              >
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  Win / Loss &amp; Net
                </p>
                <p className="mt-1 font-mono text-base font-bold text-white">
                  {creditingCandidates.length}W / {losingCandidates.length}L &bull; {marginSummary.assignedTotal} {rewardCurrency}
                </p>
                <p
                  className={`mt-0.5 text-[11px] font-semibold ${
                    marginSummary.adminDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  Net: {marginSummary.adminDelta >= 0 ? `+${marginSummary.adminDelta}` : marginSummary.adminDelta} Tokens
                </p>
              </div>
            </div>

            {/* Quick Side / Rank Auto-Fill Pills */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-950/50 p-2.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                Auto-Fill:
              </span>
              {!isBr46Or48 && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant={splitPreset === 'side_a' ? 'default' : 'outline'}
                    className="h-8 whitespace-nowrap px-3 text-xs"
                    onClick={() => {
                      if (isEditingLocked) {
                        requestPasscodeUnlock();
                        return;
                      }
                      applySplitPreset('side_a', data.participants, data.tournament.entry_fee ?? 0, ownerMarginPercent, effectiveCollected);
                    }}
                  >
                    Team A Won ({data.collection.sideACount})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={splitPreset === 'side_b' ? 'default' : 'outline'}
                    className="h-8 whitespace-nowrap px-3 text-xs"
                    onClick={() => {
                      if (isEditingLocked) {
                        requestPasscodeUnlock();
                        return;
                      }
                      applySplitPreset('side_b', data.participants, data.tournament.entry_fee ?? 0, ownerMarginPercent, effectiveCollected);
                    }}
                  >
                    Team B Won ({data.collection.sideBCount})
                  </Button>
                </>
              )}
              <Button
                type="button"
                size="sm"
                variant={splitPreset === 'top_3_br' ? 'default' : 'outline'}
                className="h-8 whitespace-nowrap px-3 text-xs"
                onClick={() => {
                  if (isEditingLocked) {
                    requestPasscodeUnlock();
                    return;
                  }
                  applySplitPreset('top_3_br', data.participants, data.tournament.entry_fee ?? 0, ownerMarginPercent, effectiveCollected);
                }}
              >
                Top 3 Split (50/30/20)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 whitespace-nowrap px-3 text-xs"
                onClick={() => {
                  if (isEditingLocked) {
                    requestPasscodeUnlock();
                    return;
                  }
                  const nextMap: Record<string, string> = {};
                  for (const p of data.participants) {
                    const k = Math.max(0, Math.round(Number(editedKills[p.registrationId] ?? 0)));
                    nextMap[p.registrationId] = String(k * Math.max(0, killRate));
                  }
                  setEditedRewards(nextMap);
                }}
              >
                Kills &times; Rate
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={creditingCandidates.length === 0 || targetDistributablePool <= 0}
                className="h-8 whitespace-nowrap border-emerald-500/40 bg-emerald-500/10 px-3 text-xs text-emerald-200 hover:bg-emerald-500/20"
                onClick={() => {
                  if (isEditingLocked) {
                    requestPasscodeUnlock();
                    return;
                  }
                  const markedIds = data.participants
                    .filter((p) => Number(editedRewards[p.registrationId] ?? 0) > 0)
                    .map((p) => p.registrationId);
                  if (markedIds.length === 0) return;
                  const split = distributePoolAcrossWinners(targetDistributablePool, markedIds);
                  setEditedRewards((prev) => {
                    const next = { ...prev };
                    for (const p of data.participants) {
                      next[p.registrationId] =
                        p.registrationId in split ? String(split[p.registrationId]) : '0';
                    }
                    return next;
                  });
                  toast.success(`Split ${targetDistributablePool} Tokens across ${markedIds.length} winner(s).`);
                }}
              >
                Split Pool Among Win ({creditingCandidates.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={data.participants.length === 0}
                className="h-8 whitespace-nowrap px-3 text-xs text-rose-200 hover:text-rose-100"
                onClick={() => {
                  if (isEditingLocked) {
                    requestPasscodeUnlock();
                    return;
                  }
                  const zeroMap: Record<string, string> = {};
                  for (const p of data.participants) zeroMap[p.registrationId] = '0';
                  setEditedRewards(zeroMap);
                }}
              >
                All Loss (0)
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

            {/* Confirmed Joined Players with Fixed Room Seat # (Token-Confirmed Entries Only) */}
            {data.participants.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-sm text-slate-400">
                <Users className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                {Number(data.tournament.entry_fee ?? 0) > 0
                  ? 'No token-confirmed players have joined this tournament yet.'
                  : 'No confirmed players have joined this tournament yet.'}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  <span>
                    Confirmed Players With Seats ({data.participants.length} / {data.tournament.maximum_slots})
                  </span>
                  <span className="font-normal normal-case text-slate-400">
                    {Number(data.tournament.entry_fee ?? 0) > 0
                      ? 'Showing only users who confirmed entry by paying tokens'
                      : 'Showing only confirmed joined players'}
                  </span>
                </div>
                <div className="grid max-h-[440px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 md:grid-cols-2">
                  {[...data.participants]
                    .sort((a, b) => a.seatNumber - b.seatNumber)
                    .map((p) => {
                      const seatNo = p.seatNumber;

                  const currKills = Math.max(0, Math.round(Number(editedKills[p.registrationId] ?? 0)));
                  const currTokens = Math.max(0, Math.round(Number(editedRewards[p.registrationId] ?? 0)));
                  const isWinMarked = currTokens > 0;
                  const isRowDeclared = Boolean(p.declaredLocked || hasDeclaredMatchLock);
                  const isRowLocked = isRowDeclared && isEditingLocked;
                  const isEditingThisWallet = walletEditTarget?.registrationId === p.registrationId;

                  const setKillsCount = (nextK: number) => {
                    if (isRowLocked) {
                      requestPasscodeUnlock();
                      return;
                    }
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
                      className={`space-y-2.5 rounded-xl border p-3 transition ${
                        p.isUserPaused
                          ? 'border-amber-500/50 bg-amber-950/15'
                          : isWinMarked
                            ? 'border-emerald-500/45 bg-emerald-950/15'
                            : 'border-slate-800 bg-slate-950/85'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-amber-400/40 bg-amber-500/15 font-mono text-xs font-black text-amber-300">
                              {seatNo}
                            </span>
                            <Badge variant={p.side === 'A' ? 'default' : 'purple'}>
                              Side {p.side}
                            </Badge>
                            <span className="truncate font-semibold text-white text-sm">{p.playerIgn}</span>
                            {isRowDeclared && (
                              <span
                                title="Result already declared & assigned"
                                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                                  (p.declaredOutcome ?? (isWinMarked ? 'win' : 'loss')) === 'win'
                                    ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                                    : 'border-slate-600 bg-slate-800/90 text-slate-200'
                                }`}
                              >
                                <Check className="h-3 w-3 text-emerald-300" />
                                {(p.declaredOutcome ?? (isWinMarked ? 'win' : 'loss')) === 'win'
                                  ? `Win +${p.declaredTokens ?? currTokens}`
                                  : 'Loss'}
                              </span>
                            )}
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
                              className="inline-flex cursor-pointer items-center gap-1 font-mono text-cyan-300 hover:underline"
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

                        {/* Quick Win / Loss Award Toggle (Locked behind admin edit passcode once assigned) */}
                        <div className="flex shrink-0 items-center gap-1.5">
                          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (isRowLocked) {
                                  requestPasscodeUnlock();
                                  return;
                                }
                                const killBase = killRate > 0 ? currKills * killRate : 0;
                                const assignedElsewhere = Math.max(0, marginSummary.assignedTotal - currTokens);
                                const remainingPool = targetDistributablePool - assignedElsewhere;
                                const nextWinAmt =
                                  currTokens > 0
                                    ? currTokens
                                    : Math.max(
                                        killBase,
                                        remainingPool > 0 ? remainingPool : defaultSingleWin
                                      );
                                setEditedRewards((prev) => ({ ...prev, [p.registrationId]: String(nextWinAmt) }));
                              }}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition ${
                                isWinMarked
                                  ? 'bg-emerald-500 text-slate-950 shadow-sm'
                                  : 'text-slate-300 hover:text-emerald-300'
                              }`}
                            >
                              {isWinMarked && isRowDeclared && <Check className="h-3 w-3" />}
                              Win
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (isRowLocked) {
                                  requestPasscodeUnlock();
                                  return;
                                }
                                setEditedRewards((prev) => ({ ...prev, [p.registrationId]: '0' }));
                              }}
                              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-bold whitespace-nowrap transition ${
                                !isWinMarked
                                  ? 'bg-rose-500/25 text-rose-200'
                                  : 'text-slate-400 hover:text-rose-300'
                              }`}
                            >
                              {!isWinMarked && isRowDeclared && <Check className="h-3 w-3" />}
                              Loss
                            </button>
                          </div>
                          {isRowLocked && (
                            <button
                              type="button"
                              onClick={requestPasscodeUnlock}
                              title="Already assigned — enter admin edit passcode to edit"
                              className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-amber-400/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                            >
                              <Lock className="h-3.5 w-3.5" />
                            </button>
                          )}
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
                            className="h-8 whitespace-nowrap px-2.5 text-xs"
                          >
                            {p.isUserPaused ? (
                              <>
                                <PlayCircle className="h-3.5 w-3.5 text-emerald-300" /> Resume
                              </>
                            ) : (
                              <>
                                <PauseCircle className="h-3.5 w-3.5 text-amber-300" /> Pause
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={isEditingThisWallet ? 'secondary' : 'outline'}
                            disabled={!p.userId}
                            onClick={() => {
                              if (isRowLocked) {
                                requestPasscodeUnlock();
                                return;
                              }
                              setWalletEditTarget(isEditingThisWallet ? null : p);
                            }}
                            className="h-8 whitespace-nowrap px-2.5 text-xs"
                          >
                            <Wallet className="h-3.5 w-3.5 text-cyan-300" /> Edit Token
                          </Button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {isBr46Or48 && (
                            <div className="flex items-center gap-1">
                              <Label className="text-[11px] text-cyan-300">Kills:</Label>
                              <button
                                type="button"
                                onClick={() => setKillsCount(currKills - 1)}
                                className="inline-flex h-8 w-6 cursor-pointer items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
                                aria-label="Decrease kills"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <Input
                                type="number"
                                min={0}
                                max={200}
                                readOnly={isRowLocked}
                                value={editedKills[p.registrationId] ?? '0'}
                                onClick={() => {
                                  if (isRowLocked) requestPasscodeUnlock();
                                }}
                                onChange={(e) => setKillsCount(Math.round(Number(e.target.value) || 0))}
                                className="h-8 w-12 px-1 text-center font-mono text-xs font-bold text-cyan-200"
                              />
                              <button
                                type="button"
                                onClick={() => setKillsCount(currKills + 1)}
                                className="inline-flex h-8 w-6 cursor-pointer items-center justify-center rounded border border-slate-700 bg-slate-900 text-slate-300 hover:text-white"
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
                              readOnly={isRowLocked}
                              value={editedRewards[p.registrationId] ?? '0'}
                              onClick={() => {
                                if (isRowLocked) requestPasscodeUnlock();
                              }}
                              onChange={(e) => {
                                if (isRowLocked) {
                                  requestPasscodeUnlock();
                                  return;
                                }
                                setEditedRewards((prev) => ({
                                  ...prev,
                                  [p.registrationId]: e.target.value,
                                }));
                              }}
                              className="h-8 w-20 text-right font-mono text-xs font-bold text-emerald-300"
                            />
                            <span className="text-xs font-semibold text-slate-400">{rewardCurrency}</span>
                          </div>
                        </div>
                      </div>

                      {isEditingThisWallet && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-cyan-500/40 bg-slate-900/95 p-2.5">
                          <select
                            aria-label="Adjustment Direction"
                            value={walletEditDir}
                            onChange={(e) => setWalletEditDir(e.target.value === 'debit' ? 'debit' : 'credit')}
                            className="h-8 min-w-[96px] shrink-0 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-bold text-white"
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
                            className="h-8 w-20 shrink-0 px-2 text-center font-mono text-xs"
                            placeholder="Amt"
                          />
                          <select
                            aria-label="Wallet Currency"
                            value={walletEditCurrency}
                            onChange={(e) => setWalletEditCurrency(e.target.value === 'AR' ? 'AR' : 'A')}
                            className="h-8 min-w-[68px] shrink-0 whitespace-nowrap rounded-lg border border-slate-700 bg-slate-950 px-2 text-xs font-bold text-amber-300"
                          >
                            <option value="A">A</option>
                            <option value="AR">AR</option>
                          </select>
                          <Input
                            value={walletEditReason}
                            onChange={(e) => setWalletEditReason(e.target.value)}
                            className="h-8 min-w-[140px] flex-1 px-2.5 text-xs"
                            placeholder="Adjustment reason"
                          />
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setWalletEditTarget(null)}
                              className="h-8 whitespace-nowrap px-2.5 text-xs"
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={walletEditBusy}
                              onClick={() => void submitInlineTokenAdjust()}
                              className="h-8 whitespace-nowrap px-3 text-xs"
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
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-3">
              <div className="text-xs text-slate-300">
                Releasing <strong className="text-emerald-300">{marginSummary.assignedTotal} {rewardCurrency}</strong> to{' '}
                <strong>{creditingCandidates.length}</strong> winner(s) &bull; Loss:{' '}
                <strong>{losingCandidates.length}</strong> &bull; Owner Benefit:{' '}
                <strong className={marginSummary.adminDelta >= 0 ? 'text-amber-300' : 'text-red-300'}>
                  {marginSummary.adminDelta >= 0 ? `+${marginSummary.adminDelta}` : marginSummary.adminDelta} Tokens
                </strong>
              </div>
              <Button
                type="button"
                onClick={() => {
                  if (isEditingLocked) {
                    requestPasscodeUnlock();
                    return;
                  }
                  setConfirmReleaseOpen(true);
                }}
                disabled={creditingCandidates.length === 0 || data.tournament.status === 'cancelled'}
                className="whitespace-nowrap bg-gradient-to-r from-emerald-500 to-cyan-500 font-bold text-slate-950 hover:brightness-110"
              >
                <Trophy className="h-4 w-4" />
                {hasDeclaredMatchLock ? 'Update Declared Results' : 'Release Winning Tokens'}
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

      {/* Passcode Unlock Modal (Required ONLY when editing already-declared Win/Loss or Amount) */}
      {passcodePromptOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
        >
          <form
            onSubmit={handleConfirmPasscodeUnlock}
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
                    Results have already been assigned once. Enter admin passcode to unlock Win/Loss or Award editing.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPasscodePromptOpen(false)}
                className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="result-edit-passcode" className="text-xs text-amber-200">
                Admin Edit Passcode *
              </Label>
              <Input
                id="result-edit-passcode"
                type="password"
                inputMode="numeric"
                value={passcodeInput}
                onChange={(e) => {
                  setPasscodeInput(e.target.value);
                  if (passcodeError) setPasscodeError('');
                }}
                placeholder="Enter 6-digit passcode"
                className="h-10 font-mono text-sm tracking-widest"
                autoFocus
              />
              {passcodeError && <p className="text-xs text-rose-400">{passcodeError}</p>}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
              <Button type="button" size="sm" variant="outline" onClick={() => setPasscodePromptOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" className="bg-amber-400 font-bold text-slate-950 hover:bg-amber-300">
                Verify &amp; Unlock
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Enhanced Release Winning Tokens & Complete Match Confirmation Modal */}
      {confirmReleaseOpen && data && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="release-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-emerald-400/45 bg-[#0b1122] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 text-emerald-300">
                  <Trophy className="h-5 w-5" />
                </span>
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                    {hasDeclaredMatchLock ? 'Passcode Verified Update' : 'Match Payout Confirmation'}
                  </span>
                  <h3 id="release-confirm-title" className="mt-1 font-display text-lg font-bold text-white">
                    {hasDeclaredMatchLock
                      ? 'Update Declared Win/Loss & Payout?'
                      : 'Release Winning Tokens & Complete Match?'}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-300">{data.tournament.title_en}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={releasingTokens}
                onClick={() => setConfirmReleaseOpen(false)}
                className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Summary KPI Grid */}
            <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
                <p className="text-[10px] uppercase text-slate-400">Collected</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-white">{effectiveCollected}</p>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-2.5">
                <p className="text-[10px] uppercase text-emerald-300">Winners / Loss</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-emerald-200">
                  {creditingCandidates.length}W / {losingCandidates.length}L
                </p>
              </div>
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/25 p-2.5">
                <p className="text-[10px] uppercase text-cyan-300">Total Payout</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-cyan-200">
                  {marginSummary.assignedTotal} {rewardCurrency}
                </p>
              </div>
              <div
                className={`rounded-xl border p-2.5 ${
                  marginSummary.adminDelta >= 0
                    ? 'border-amber-500/30 bg-amber-950/20'
                    : 'border-rose-500/45 bg-rose-950/30'
                }`}
              >
                <p className="text-[10px] uppercase text-slate-300">Owner Benefit</p>
                <p
                  className={`mt-0.5 font-mono text-sm font-bold ${
                    marginSummary.adminDelta >= 0 ? 'text-amber-300' : 'text-rose-300'
                  }`}
                >
                  {marginSummary.adminDelta >= 0 ? `+${marginSummary.adminDelta}` : marginSummary.adminDelta}
                </p>
              </div>
            </div>

            {marginSummary.adminDelta < 0 && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-950/25 px-3 py-2 text-xs text-rose-200">
                Warning: Payout ({marginSummary.assignedTotal}) exceeds collected pool ({effectiveCollected}).
              </div>
            )}

            {/* Player Breakdown List */}
            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 text-xs">
              {winnerCandidates.map((w) => (
                <div
                  key={`${w.seatNumber}-${w.userId}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/70 px-2.5 py-1.5"
                >
                  <div className="min-w-0 flex-1 truncate">
                    <span className="font-mono font-bold text-amber-300">#{w.seatNumber}</span>{' '}
                    <span className="font-semibold text-white">{w.playerIgn}</span>{' '}
                    <span className="font-mono text-[11px] text-slate-400">({w.playerUid})</span>
                  </div>
                  <Badge variant={w.tokens > 0 ? 'success' : 'muted'} className="shrink-0 font-mono">
                    {w.tokens > 0 ? `WIN +${w.tokens} ${w.tokenCurrency}` : 'LOSS'}
                  </Badge>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={releaseMarkCompleted}
                  onChange={(e) => setReleaseMarkCompleted(e.target.checked)}
                />
                <span>Mark match Completed after release</span>
              </label>
              <span className="text-[11px] text-slate-400">
                10,000 cap &amp; idempotent lock active
              </span>
            </div>

            {hasDeclaredMatchLock && (
              <div className="space-y-1.5 rounded-xl border border-amber-400/35 bg-amber-950/20 p-3">
                <Label htmlFor="confirm-release-passcode" className="text-xs font-semibold text-amber-200">
                  Passcode Required for Re-Edit *
                </Label>
                <Input
                  id="confirm-release-passcode"
                  type="password"
                  inputMode="numeric"
                  value={editPasscodeUnlocked || releasePasscodeInput}
                  onChange={(e) => {
                    setEditPasscodeUnlocked('');
                    setReleasePasscodeInput(e.target.value);
                  }}
                  placeholder="Enter admin edit passcode"
                  className="h-9 font-mono text-xs tracking-widest"
                />
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 pt-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={releasingTokens}
                onClick={() => setConfirmReleaseOpen(false)}
                className="min-w-[96px]"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={
                  releasingTokens ||
                  creditingCandidates.length === 0 ||
                  (hasDeclaredMatchLock &&
                    !(editPasscodeUnlocked || releasePasscodeInput.trim()))
                }
                onClick={() => void handleReleaseWinners()}
                className="min-w-[180px] bg-gradient-to-r from-emerald-500 to-cyan-500 font-bold text-slate-950 hover:brightness-110"
              >
                <CheckCircle2 className="h-4 w-4" />
                {releasingTokens
                  ? 'Processing...'
                  : hasDeclaredMatchLock
                    ? 'Confirm Update'
                    : `Release ${marginSummary.assignedTotal} ${rewardCurrency}`}
              </Button>
            </div>
          </div>
        </div>
      )}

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
