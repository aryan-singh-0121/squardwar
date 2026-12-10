'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Gamepad2, KeyRound, Users, BellRing, QrCode, Upload, Coins, XCircle, ShieldCheck, Trash2, Pencil, Trophy, PauseCircle, PlayCircle, ListChecks, CheckCircle2, Plus, SearchCheck } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import { ARENAX_POSTER_PRESETS } from '@/lib/utilities/posters';
import type { RoomSeatEntry } from '@/features/tournaments/service';
import type { AdminRoomSecretEntry } from '@/features/tournaments/room-secrets';
import type { PauseStateEntry } from '@/features/tournaments/pause-state';
import { MatchRoomSeatGrid } from '@/components/tournament/match-room-seat-grid';
import { QuickDateTimePicker, buildClockPreset } from '@/components/admin/quick-datetime-picker';
import { DeclareWinnersPanel } from '@/components/admin/declare-winners-panel';
import { ConfirmActionDialog } from '@/components/admin/confirm-action-dialog';
import type { GameMode, Match, Tournament, TournamentMode } from '@/types/database';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface ApprovedTeamOption {
  id?: string;
  tournament_id: string;
  team_id: string;
  status?: string;
  seat_number?: number | null;
  submitted_ff_ign?: string | null;
  submitted_ff_uid?: string | null;
  teams: { id: string; team_name: string } | null;
}

function toLocalInputValue(dateMs: number): string {
  const d = new Date(dateMs);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function twentyMinutesBefore(localDateStr: string): string {
  const ms = new Date(localDateStr).getTime();
  if (Number.isNaN(ms)) return localDateStr;
  return toLocalInputValue(ms - 20 * 60_000);
}

interface RegisteredPlayerOption {
  id: string;
  username: string;
  game_nickname: string | null;
  freefire_uid: string | null;
}

export function AdminMatchManager({
  tournaments,
  matches,
  approvedTeams,
  players = [],
  roomSecretsMap = {},
  pauseStatesMap = {},
}: {
  tournaments: Tournament[];
  matches: Array<Match & { tournaments: { title_en: string; winning_prize_tokens?: number | null } | null; match_teams: Array<{ team_id: string }> }>;
  approvedTeams: ApprovedTeamOption[];
  players?: RegisteredPlayerOption[];
  roomSecretsMap?: Record<string, AdminRoomSecretEntry>;
  pauseStatesMap?: Record<string, PauseStateEntry>;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'matches' | 'create' | 'seats' | 'vault'>(
    matches.length > 0 ? 'matches' : 'create'
  );
  const [winnerTarget, setWinnerTarget] = useState<(typeof matches)[number] | null>(null);
  const [pauseMatchTarget, setPauseMatchTarget] = useState<(typeof matches)[number] | null>(null);
  const [pauseMatchReason, setPauseMatchReason] = useState('');
  const [pauseNotifyPlayers, setPauseNotifyPlayers] = useState(true);
  const [editingMatchId, setEditingMatchId] = useState<string | undefined>(undefined);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    variant: 'danger' | 'warning' | 'primary';
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [tournamentId, setTournamentId] = useState(tournaments[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [gameMode, setGameMode] = useState<GameMode>('custom');
  const [mode, setMode] = useState<TournamentMode>('squad');
  const [customTeamSize, setCustomTeamSize] = useState(4);
  const [isTeamVsTeam, setIsTeamVsTeam] = useState(false);
  const [entryFee, setEntryFee] = useState(0);
  const [winningPrizeTokens, setWinningPrizeTokens] = useState(200);
  const [paymentQrUrl, setPaymentQrUrl] = useState('');
  const [posterUrl, setPosterUrl] = useState('/images/posters/bermuda-royale.svg');
  const [iconUrl, setIconUrl] = useState('/icons/favicon.svg');
  const [rulesEn, setRulesEn] = useState('');
  const [highlightsEn, setHighlightsEn] = useState('');
  const [matchNumber, setMatchNumber] = useState(1);
  const [map, setMap] = useState('Bermuda');
  const [scheduledAt, setScheduledAt] = useState(() => toLocalInputValue(Date.now() + 3600_000 * 2));
  const [roomReleaseAt, setRoomReleaseAt] = useState(() => toLocalInputValue(Date.now() + 3600_000 * 2 - 20 * 60_000));
  const [autoRelease20m, setAutoRelease20m] = useState(true);
  const [status, setStatus] = useState<Match['status']>('scheduled');
  const [createRoomId, setCreateRoomId] = useState('');
  const [createRoomPassword, setCreateRoomPassword] = useState('');

  // Room Secret form state
  const [secretMatchId, setSecretMatchId] = useState(matches[0]?.id ?? '');
  const [roomId, setRoomId] = useState(() => (matches[0] ? roomSecretsMap[matches[0].id]?.room_id ?? '' : ''));
  const [roomPassword, setRoomPassword] = useState(() => (matches[0] ? roomSecretsMap[matches[0].id]?.room_password ?? '' : ''));
  const [secretReleaseAt, setSecretReleaseAt] = useState(() => {
    const first = matches[0];
    return first ? twentyMinutesBefore(toLocalInputValue(new Date(first.scheduled_at).getTime())) : toLocalInputValue(Date.now() + 40 * 60_000);
  });

  // Team assignment
  const [assignMatchId, setAssignMatchId] = useState(matches[0]?.id ?? '');
  const [selectedTeamIds, setSelectedTeamIds] = useState<string[]>([]);
  const [cancelMatchTarget, setCancelMatchTarget] = useState<(typeof matches)[number] | null>(null);
  const [cancelMatchReason, setCancelMatchReason] = useState('');
  const [refundOnCancel, setRefundOnCancel] = useState(true);

  // Admin Match Room Seat & Side UID Allocation state
  const [seatTournamentId, setSeatTournamentId] = useState(
    matches[0]?.tournament_id ?? tournaments[0]?.id ?? ''
  );
  const [seatMatchId, setSeatMatchId] = useState(matches[0]?.id ?? '');
  const [roomSeatsList, setRoomSeatsList] = useState<RoomSeatEntry[]>([]);
  const [seatNumber, setSeatNumber] = useState(1);
  const [seatSide, setSeatSide] = useState<'ally' | 'enemy' | 'auto'>('ally');
  const [seatPlayerIgn, setSeatPlayerIgn] = useState('');
  const [seatPlayerUid, setSeatPlayerUid] = useState('');
  const [seatTeamName, setSeatTeamName] = useState('');
  const [seatUserId, setSeatUserId] = useState<string>('');
  const [loadingSeats, setLoadingSeats] = useState(false);
  const [lookingUpSeatUid, setLookingUpSeatUid] = useState(false);
  const [seatUidLookupInfo, setSeatUidLookupInfo] = useState<string | null>(null);

  const handleLookupSeatUid = async () => {
    const clean = seatPlayerUid.replace(/\D/g, '');
    if (clean.length < 6) {
      toast.error('Enter a 6-15 digit Free Fire UID first.');
      return;
    }
    setLookingUpSeatUid(true);
    setSeatUidLookupInfo(null);
    try {
      const res = await fetch(`/api/v1/freefire/player?uid=${encodeURIComponent(clean)}&region=IND`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'UID lookup failed');
        return;
      }
      if (data.found && data.nickname) {
        setSeatPlayerIgn(data.nickname);
        const detail = [
          data.nickname,
          data.level ? `Lv.${data.level}` : null,
          data.guildName ? `Guild: ${data.guildName}` : null,
          data.banStatus ?? null,
        ]
          .filter(Boolean)
          .join(' • ');
        setSeatUidLookupInfo(detail);
        toast.success(`Found FF Player: ${data.nickname}`);
      } else {
        setSeatUidLookupInfo(data.message || 'UID format valid; manual IGN entry ready.');
        toast.info(data.message || 'No cached IGN; enter IGN manually.');
      }
    } finally {
      setLookingUpSeatUid(false);
    }
  };

  const [busy, setBusy] = useState(false);

  const loadTournamentSeats = useCallback(async (tId: string) => {
    if (!tId) return;
    setLoadingSeats(true);
    try {
      const res = await fetch(`/api/v1/admin/matches/seats?tournamentId=${encodeURIComponent(tId)}`);
      if (res.ok) {
        const d = await res.json();
        setRoomSeatsList((d.roomSeats ?? []) as RoomSeatEntry[]);
      }
    } catch {
      // Ignore transient fetch failures
    } finally {
      setLoadingSeats(false);
    }
  }, []);

  useEffect(() => {
    if (!seatTournamentId) return;
    let active = true;
    const timer = setTimeout(() => {
      void loadTournamentSeats(seatTournamentId).then(() => {
        if (!active) return;
      });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [seatTournamentId, loadTournamentSeats]);

  const handleAssignSeatUid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seatTournamentId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/matches/seats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId: seatTournamentId,
          matchId: seatMatchId || null,
          seatNumber,
          teamSide: seatSide,
          playerIgn: seatPlayerIgn.trim(),
          playerUid: seatPlayerUid.trim(),
          teamName: seatTeamName.trim() || undefined,
          userId: seatUserId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not save seat UID');
        return;
      }
      toast.success(
        `Locked Seat #${seatNumber} (${seatSide === 'enemy' ? 'Enemy Side B' : 'Side A'}) -> ${seatPlayerIgn} (UID: ${seatPlayerUid})`
      );
      await loadTournamentSeats(seatTournamentId);
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const handleClearAdminSeat = async (targetSeatNum: number) => {
    if (!seatTournamentId) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/v1/admin/matches/seats?tournamentId=${encodeURIComponent(seatTournamentId)}&seatNumber=${targetSeatNum}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        toast.success(`Cleared admin UID from Seat #${targetSeatNum}`);
        await loadTournamentSeats(seatTournamentId);
        router.refresh();
      } else {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || 'Could not clear seat');
      }
    } finally {
      setBusy(false);
    }
  };

  const uploadMatchAsset = async (file: File, prefix: string, onDone: (url: string) => void) => {
    const folder = prefix.includes('qr') ? 'qr-codes' : 'assets';
    const { data, error } = await uploadSecureImage({
      bucket: 'match-assets',
      folder,
      file,
    });
    if (error || !data) {
      toast.error(error || 'Upload failed');
      return;
    }
    onDone(data.publicUrl);
    toast.success('Uploaded securely to match-assets');
  };

  const saveMatchRecord = async () => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingMatchId || undefined,
          tournament_id: tournamentId,
          title: title || undefined,
          game_mode: gameMode,
          mode,
          custom_team_size: customTeamSize,
          is_team_vs_team: isTeamVsTeam,
          entry_fee: entryFee,
          winning_prize_tokens: winningPrizeTokens,
          payment_qr_url: paymentQrUrl || null,
          poster_url: posterUrl || null,
          icon_url: iconUrl || null,
          rules_en: rulesEn,
          highlights_en: highlightsEn,
          match_number: matchNumber,
          map,
          scheduled_at: new Date(scheduledAt).toISOString(),
          room_release_at: new Date(roomReleaseAt).toISOString(),
          status,
          room_id: createRoomId.trim() || undefined,
          room_password: createRoomPassword.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Failed to save match');
      else {
        toast.success(
          editingMatchId
            ? data.roomSaved
              ? 'Match & Custom Room ID/Password updated!'
              : 'Match updated!'
            : data.roomSaved
              ? 'Match + Custom Room ID & Password created!'
              : 'Match created & scheduled'
        );
        setEditingMatchId(undefined);
        setCreateRoomId('');
        setCreateRoomPassword('');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setConfirmState({
      title: editingMatchId
        ? `Confirm & Save Changes to Match #${matchNumber}?`
        : `Confirm & Create Match #${matchNumber}?`,
      description: `Map: ${map} • Entry: ${entryFee ? `₹${entryFee}` : 'FREE'} • Prize: ${winningPrizeTokens} Tokens${createRoomId ? ` • Room ID: ${createRoomId}` : ''}`,
      confirmLabel: editingMatchId ? 'Confirm & Save Match' : 'Confirm & Create Match',
      variant: 'primary',
      onConfirm: saveMatchRecord,
    });
  };

  const handleSaveSecret = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!secretMatchId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/matches', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          match_id: secretMatchId,
          room_id: roomId,
          room_password: roomPassword,
          release_at: new Date(secretReleaseAt).toISOString(),
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Failed to save room secret');
      else {
        setRoomId('');
        setRoomPassword('');
        toast.success('Private room credentials stored securely in internal schema.');
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSendRoomPush = async () => {
    if (!secretMatchId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/notifications/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'match_room_alert', matchId: secretMatchId }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Could not dispatch room notifications');
      else {
        toast.success(`Notified ${data.notifiedUsers} participant(s) (Push sent: ${data.push?.sent ?? 0})`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleAssignTeams = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignMatchId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/matches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'assign_teams',
          matchId: assignMatchId,
          teamIds: selectedTeamIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) toast.error(data.error || 'Failed to assign teams');
      else {
        toast.success(`Assigned ${data.assigned} approved teams to match.`);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  const assignTargetMatch = matches.find((m) => m.id === assignMatchId);
  const eligibleTeams = approvedTeams.filter(
    (at) => (!assignTargetMatch || at.tournament_id === assignTargetMatch.tournament_id) && (!at.status || at.status === 'approved')
  );
  const pendingLobbyRegs = approvedTeams.filter(
    (at) => (!assignTargetMatch || at.tournament_id === assignTargetMatch.tournament_id) && at.status === 'pending'
  );
  const selectedSeatTournament = tournaments.find((t) => t.id === seatTournamentId);
  const adminAssignedSeats = roomSeatsList.filter((s) => s.is_admin_assigned);

  const togglePauseMatch = async (matchRow: (typeof matches)[number], shouldPause: boolean) => {
    if (shouldPause && pauseMatchReason.trim().length < 3) {
      toast.error('Please enter a pause reason (at least 3 characters).');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/v1/admin/matches/pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'match',
          targetId: matchRow.id,
          isPaused: shouldPause,
          reason: shouldPause ? pauseMatchReason.trim() : 'Resumed',
          notifyPlayers: shouldPause && pauseNotifyPlayers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not update match pause state');
        return;
      }
      toast.success(shouldPause ? `Match paused (${pauseMatchReason.trim()})` : 'Match resumed!');
      setPauseMatchTarget(null);
      setPauseMatchReason('');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  const quickApproveReg = async (registrationId: string) => {
    setBusy(true);
    try {
      const res = await fetch('/api/v1/registrations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registrationId, status: 'approved', note: 'Approved from Match Lobby' }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        toast.error(d.error || 'Could not approve registration');
        return;
      }
      toast.success('Registration approved — now assignable to lobby!');
      router.refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Clean 4-Tab Match Control Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
        <div className="flex flex-wrap gap-2">
          {(
            [
              ['matches', `Created Matches (${matches.length})`, ListChecks, 'cyan'],
              ['create', editingMatchId ? 'Editing Match' : '+ Create / Edit Match', Plus, 'amber'],
              ['seats', 'Fill Seat UIDs (Side A vs B)', ShieldCheck, 'emerald'],
              ['vault', 'Room Vault & Lobby Teams', KeyRound, 'violet'],
            ] as const
          ).map(([key, label, Icon, tone]) => {
            const activeCls =
              tone === 'cyan'
                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                : tone === 'amber'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : tone === 'emerald'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-violet-400 bg-violet-500/20 text-violet-200';
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                  activeTab === key
                    ? activeCls
                    : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {winnerTarget && (
        <DeclareWinnersPanel
          tournamentId={winnerTarget.tournament_id}
          matchId={winnerTarget.id}
          title={winnerTarget.title || winnerTarget.tournaments?.title_en || `Match #${winnerTarget.match_number}`}
          prizePool={winnerTarget.winning_prize_tokens ?? winnerTarget.tournaments?.winning_prize_tokens ?? 0}
          onClose={() => setWinnerTarget(null)}
          onCompleted={() => {
            setWinnerTarget(null);
            router.refresh();
          }}
        />
      )}

      {activeTab === 'seats' && (
      <Card id="room-seat-uid-editor" className="ax-ff-frame ax-ff-ember-glow border-amber-400/40">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-2xl text-amber-300">
            <ShieldCheck className="h-5 w-5" />
            <span>Created Matches — Fill Player UIDs &amp; Sides (Free Fire Custom Room)</span>
          </CardTitle>
          <CardDescription className="text-slate-300">
            Select any created match or tournament below and fill players&apos; Free Fire UID &amp; Side (
            <strong>Side A / Ally</strong> vs <strong>Side B / Enemy</strong>). Any player coming to join immediately sees who is in this match on both sides.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Select Created Match / Tournament Room</Label>
              <select
                value={seatTournamentId}
                onChange={(e) => {
                  const nextT = e.target.value;
                  setSeatTournamentId(nextT);
                  const matched = matches.find((m) => m.tournament_id === nextT);
                  setSeatMatchId(matched?.id ?? '');
                }}
                className="h-10 w-full rounded-lg border border-amber-400/35 bg-slate-950/90 px-3 text-sm text-white"
              >
                {tournaments.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title_en} ({t.map} • {t.maximum_slots} seats)
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label>Quick-Fill From Registered Players (Optional)</Label>
              <select
                value={seatUserId}
                onChange={(e) => {
                  const pid = e.target.value;
                  setSeatUserId(pid);
                  const p = players.find((item) => item.id === pid);
                  if (p) {
                    setSeatPlayerIgn(p.game_nickname || p.username);
                    if (p.freefire_uid) setSeatPlayerUid(p.freefire_uid);
                  }
                }}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/90 px-3 text-sm text-white"
              >
                <option value="">-- Choose registered player or enter UID manually --</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.game_nickname || p.username} (@{p.username}) {p.freefire_uid ? `• UID: ${p.freefire_uid}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <form onSubmit={handleAssignSeatUid} className="grid gap-3 rounded-xl border border-slate-800 bg-slate-950/80 p-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="space-y-1">
              <Label htmlFor="seat-num-input">Seat # (1-{selectedSeatTournament?.maximum_slots ?? 48})</Label>
              <Input
                id="seat-num-input"
                type="number"
                min={1}
                max={Math.min(64, selectedSeatTournament?.maximum_slots ?? 48)}
                value={seatNumber}
                onChange={(e) => {
                  const n = Number(e.target.value) || 1;
                  setSeatNumber(n);
                  setSeatSide(n % 2 === 1 ? 'ally' : 'enemy');
                }}
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="seat-side-select">Room Side</Label>
              <select
                id="seat-side-select"
                value={seatSide}
                onChange={(e) => setSeatSide(e.target.value as 'ally' | 'enemy' | 'auto')}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-white"
              >
                <option value="ally">Side A (Your Side / Ally)</option>
                <option value="enemy">Side B (Enemy Side)</option>
                <option value="auto">Auto (Odd=A, Even=B)</option>
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1">
                <Label htmlFor="seat-uid-input">Free Fire UID *</Label>
                <button
                  type="button"
                  onClick={handleLookupSeatUid}
                  disabled={lookingUpSeatUid}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-cyan-400/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                >
                  <SearchCheck className="h-2.5 w-2.5" />
                  {lookingUpSeatUid ? '...' : 'FF API'}
                </button>
              </div>
              <Input
                id="seat-uid-input"
                value={seatPlayerUid}
                onChange={(e) => setSeatPlayerUid(e.target.value.replace(/\D/g, '').slice(0, 15))}
                placeholder="6-15 digit UID"
                required
                className="font-mono"
              />
              {seatUidLookupInfo && (
                <p className="text-[10px] text-cyan-300 truncate" title={seatUidLookupInfo}>
                  {seatUidLookupInfo}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="seat-ign-input">Player IGN *</Label>
              <Input
                id="seat-ign-input"
                value={seatPlayerIgn}
                onChange={(e) => setSeatPlayerIgn(e.target.value)}
                placeholder="e.g. AMITBHAI"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="seat-team-input">Team Name (Opt.)</Label>
              <Input
                id="seat-team-input"
                value={seatTeamName}
                onChange={(e) => setSeatTeamName(e.target.value)}
                placeholder="Squad / Side"
              />
            </div>

            <div className="flex items-end">
              <Button type="submit" disabled={busy || !seatTournamentId} className="ax-ff-btn-gold w-full border-0 text-xs">
                Lock UID into Seat #{seatNumber}
              </Button>
            </div>
          </form>

          {selectedSeatTournament && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  Click any empty slot below to select that Seat # &amp; Side ({loadingSeats ? 'Syncing...' : `${roomSeatsList.length} / ${selectedSeatTournament.maximum_slots} Filled`})
                </span>
                {adminAssignedSeats.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {adminAssignedSeats.map((s) => (
                      <button
                        key={s.seat_number}
                        type="button"
                        onClick={() => {
                          const seatNum = s.seat_number;
                          if (!seatNum) return;
                          setConfirmState({
                            title: `Remove "${s.player_ign}" from Seat #${seatNum}?`,
                            description: 'This frees the seat slot in the Free Fire Custom Room grid.',
                            confirmLabel: 'Confirm Remove Seat',
                            variant: 'danger',
                            onConfirm: async () => {
                              await handleClearAdminSeat(seatNum);
                            },
                          });
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 font-mono text-[10px] text-rose-200 hover:bg-rose-500/25"
                        title="Remove admin-assigned UID from this seat"
                      >
                        <Trash2 className="h-2.5 w-2.5" /> Clear #{s.seat_number} ({s.player_ign})
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <MatchRoomSeatGrid
                maximumSlots={selectedSeatTournament.maximum_slots}
                roomSeats={roomSeatsList}
                isTeamVsTeam={Boolean(selectedSeatTournament.is_team_vs_team)}
                interactive
                selectedSeat={seatNumber}
                onSelectSeat={(n) => {
                  setSeatNumber(n);
                  setSeatSide(n % 2 === 1 ? 'ally' : 'enemy');
                }}
                roomInfo={{
                  title: selectedSeatTournament.title_en,
                  map: selectedSeatTournament.map,
                  bannerUrl: selectedSeatTournament.banner_url,
                  mode: selectedSeatTournament.mode,
                  gameMode: selectedSeatTournament.game_mode,
                  entryFee: selectedSeatTournament.entry_fee ?? 0,
                  winningPrizeTokens: selectedSeatTournament.winning_prize_tokens ?? 0,
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {activeTab === 'create' && (
      <Card id="create-edit-match-card" className="ax-glow-border">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-2xl">
            <Gamepad2 className="h-5 w-5 text-cyan-400" />
            <span>
              {editingMatchId
                ? `Edit Match #${matchNumber} & Custom Room ID/Password`
                : 'Create Match (with Custom Room ID & Password, Modes, Entry Fee QR & Tokens)'}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateMatch} className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Parent Tournament</Label>
              <select
                value={tournamentId}
                onChange={(e) => setTournamentId(e.target.value)}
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
              <Label>Match #</Label>
              <Input
                type="number"
                min={1}
                value={matchNumber}
                onChange={(e) => setMatchNumber(Number(e.target.value))}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Match Title (Optional)</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Bermuda Night Qualifier #1" />
            </div>

            <div className="space-y-1.5">
              <Label>Select Mode</Label>
              <select
                value={gameMode}
                onChange={(e) => setGameMode(e.target.value as GameMode)}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                <option value="custom">Custom</option>
                <option value="cs_rank">CS Rank</option>
                <option value="br_rank">BR Rank</option>
                <option value="battle_royale">Battle Royale</option>
                <option value="clash_squad">Clash Squad</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label>Player Section</Label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as TournamentMode)}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                <option value="solo">Solo vs Solo</option>
                <option value="duo">Duo</option>
                <option value="squad">Squad</option>
                <option value="custom">Custom</option>
              </select>
            </div>

            {mode === 'custom' && (
              <div className="space-y-1.5">
                <Label>Custom Players / Team</Label>
                <Input
                  type="number"
                  min={1}
                  max={12}
                  value={customTeamSize}
                  onChange={(e) => setCustomTeamSize(Number(e.target.value))}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Entry Fee (₹ / 0 = Free)</Label>
              <Input
                type="number"
                min={0}
                value={entryFee}
                onChange={(e) => setEntryFee(Number(e.target.value))}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <Coins className="h-3.5 w-3.5 text-amber-400" /> Winning Prize (Game Tokens)
              </Label>
              <Input
                type="number"
                min={0}
                value={winningPrizeTokens}
                onChange={(e) => setWinningPrizeTokens(Number(e.target.value))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Map</Label>
              <Input value={map} onChange={(e) => setMap(e.target.value)} required />
            </div>

            <div className="flex items-center sm:col-span-3">
              <label className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-100">
                <input
                  type="checkbox"
                  checked={isTeamVsTeam}
                  onChange={(e) => setIsTeamVsTeam(e.target.checked)}
                />
                <span>
                  Team vs Team Match (2 Full Team Slots: Team A vs Team B — 1 Captain pays all team tickets in 1 payment)
                </span>
              </label>
            </div>

            <div className="sm:col-span-2">
              <QuickDateTimePicker
                label="Match Date & Time"
                value={scheduledAt}
                accent="amber"
                onChange={(nextSched) => {
                  setScheduledAt(nextSched);
                  if (autoRelease20m) {
                    setRoomReleaseAt(twentyMinutesBefore(nextSched));
                  }
                }}
                presets={[
                  {
                    label: '+25m',
                    getValue: () => toLocalInputValue(Date.now() + 25 * 60_000),
                  },
                  {
                    label: '+1h',
                    getValue: () => toLocalInputValue(Date.now() + 60 * 60_000),
                  },
                  {
                    label: '+2h',
                    getValue: () => toLocalInputValue(Date.now() + 120 * 60_000),
                  },
                  {
                    label: 'Today 8 PM',
                    getValue: () => buildClockPreset(0, 20, 0),
                  },
                  {
                    label: 'Today 9 PM',
                    getValue: () => buildClockPreset(0, 21, 0),
                  },
                  {
                    label: 'Tomorrow 8 PM',
                    getValue: () => buildClockPreset(1, 20, 0),
                  },
                ]}
              />
            </div>

            <div className="space-y-2">
              <QuickDateTimePicker
                label="Room Auto-Release"
                value={roomReleaseAt}
                accent="cyan"
                helperText="Auto-releases Room ID & Password + sends notification before match."
                onChange={(nextRel) => {
                  setAutoRelease20m(false);
                  setRoomReleaseAt(nextRel);
                }}
                presets={[
                  {
                    label: '20m Before',
                    getValue: () => {
                      setAutoRelease20m(true);
                      return twentyMinutesBefore(scheduledAt);
                    },
                  },
                  {
                    label: '30m Before',
                    getValue: () => {
                      setAutoRelease20m(false);
                      return toLocalInputValue(new Date(scheduledAt).getTime() - 30 * 60_000);
                    },
                  },
                  {
                    label: 'Release Now',
                    getValue: () => {
                      setAutoRelease20m(false);
                      return toLocalInputValue(Date.now());
                    },
                  },
                ]}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Status</Label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as Match['status'])}
                className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
              >
                <option value="scheduled">Scheduled</option>
                <option value="room_released">Room Released</option>
                <option value="live">Live</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label>QR Code for This Match (UPI Payment QR)</Label>
              <div className="flex gap-2">
                <Input
                  value={paymentQrUrl}
                  onChange={(e) => setPaymentQrUrl(e.target.value)}
                  placeholder="https://... or upload match QR"
                />
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200">
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Upload QR</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadMatchAsset(f, 'qr/match', setPaymentQrUrl);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Match Icon Image</Label>
              <div className="flex gap-2">
                <Input value={iconUrl} onChange={(e) => setIconUrl(e.target.value)} />
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Icon</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) uploadMatchAsset(f, 'icons/match', setIconUrl);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2 sm:col-span-3">
              <Label>Match Poster (Select Preset or Upload Custom)</Label>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {ARENAX_POSTER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPosterUrl(p.url)}
                    className={`overflow-hidden rounded-lg border text-left cursor-pointer ${
                      posterUrl === p.url ? 'border-cyan-400 ring-2 ring-cyan-400/40' : 'border-slate-800'
                    }`}
                  >
                    <img src={p.url} alt={p.label} className="h-14 w-full object-cover" />
                    <p className="truncate px-2 py-1 text-[10px] text-slate-300">{p.label}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 sm:col-span-3 md:col-span-1">
              <Label>Rules for this Match</Label>
              <Textarea value={rulesEn} onChange={(e) => setRulesEn(e.target.value)} placeholder="No emulator, no teaming, screenshot required..." />
            </div>
            <div className="space-y-1.5 sm:col-span-3 md:col-span-2">
              <Label>Highlights for this Match</Label>
              <Textarea value={highlightsEn} onChange={(e) => setHighlightsEn(e.target.value)} placeholder="Winner gets Game Tokens, live broadcast highlights, MVP bonus..." />
            </div>

            <div className="space-y-3 rounded-xl border border-violet-500/35 bg-violet-950/20 p-4 sm:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-violet-300">
                  <KeyRound className="h-4 w-4" /> Free Fire Custom Room ID &amp; Password (Optional — Change Anytime)
                </p>
                <Badge variant="purple">Stored in Internal Vault</Badge>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Custom Room ID</Label>
                  <Input
                    value={createRoomId}
                    onChange={(e) => setCreateRoomId(e.target.value)}
                    placeholder="e.g. 11357410"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Room Password</Label>
                  <Input
                    value={createRoomPassword}
                    onChange={(e) => setCreateRoomPassword(e.target.value)}
                    placeholder="e.g. FF9900"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Fill now while creating the match or leave blank and update anytime later via Edit Match.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 sm:col-span-3">
              <Button type="submit" disabled={busy}>
                {editingMatchId ? 'Save Match & Room ID/Pass' : 'Create & Save Match'}
              </Button>
              {editingMatchId && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setEditingMatchId(undefined);
                    setCreateRoomId('');
                    setCreateRoomPassword('');
                  }}
                >
                  Cancel Edit
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
      )}

      {activeTab === 'vault' && (
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="ax-glow-border">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-violet-400" />
              <span>Private Room Credentials (Internal Schema)</span>
            </CardTitle>
            <CardDescription>
              Delivered inside the player&apos;s Match Ticket section only after payment/registration approval and release time.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSecret} className="space-y-3">
              <div className="space-y-1.5">
                <Label>Match</Label>
                <select
                  value={secretMatchId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSecretMatchId(nextId);
                    const target = matches.find((m) => m.id === nextId);
                    if (target) {
                      setSecretReleaseAt(twentyMinutesBefore(toLocalInputValue(new Date(target.scheduled_at).getTime())));
                    }
                    const existingSecret = roomSecretsMap[nextId];
                    setRoomId(existingSecret?.room_id ?? '');
                    setRoomPassword(existingSecret?.room_password ?? '');
                  }}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                >
                  {matches.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title || m.tournaments?.title_en} — Match #{m.match_number} ({m.map})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Room ID</Label>
                  <Input value={roomId} onChange={(e) => setRoomId(e.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label>Room Password</Label>
                  <Input value={roomPassword} onChange={(e) => setRoomPassword(e.target.value)} required />
                </div>
              </div>
              <QuickDateTimePicker
                label="Auto-Release At"
                value={secretReleaseAt}
                onChange={setSecretReleaseAt}
                accent="amber"
                helperText="Credentials release in joined players' Match Tickets at this exact time."
                presets={[
                  {
                    label: 'Sync 20m Before Match',
                    getValue: () => {
                      const target = matches.find((m) => m.id === secretMatchId);
                      return target
                        ? twentyMinutesBefore(toLocalInputValue(new Date(target.scheduled_at).getTime()))
                        : secretReleaseAt;
                    },
                  },
                  {
                    label: 'Release Now',
                    getValue: () => toLocalInputValue(Date.now()),
                  },
                ]}
              />
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={busy || !secretMatchId}>
                  Save Private Room Credentials
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !secretMatchId}
                  onClick={() =>
                    setConfirmState({
                      title: 'Send Room ID & Password Push Notification Now?',
                      description: 'All verified ticket holders for this match will receive an alert immediately.',
                      confirmLabel: 'Confirm & Send Push',
                      variant: 'warning',
                      onConfirm: handleSendRoomPush,
                    })
                  }
                >
                  <BellRing className="h-4 w-4 text-cyan-400" />
                  <span>Notify Ticket Holders (Push)</span>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-emerald-400" />
              <span>Lobby Participants &amp; Assign Teams</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAssignTeams} className="space-y-3">
              <div className="space-y-1.5">
                <Label>Match</Label>
                <select
                  value={assignMatchId}
                  onChange={(e) => setAssignMatchId(e.target.value)}
                  className="h-10 w-full rounded-lg border border-slate-700 bg-slate-950/80 px-3 text-sm text-white"
                >
                  {matches.length === 0 ? (
                    <option value="">Create a match first (+ Create / Edit Match tab)</option>
                  ) : (
                    matches.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title || m.tournaments?.title_en} — Match #{m.match_number} ({m.match_teams.length} assigned)
                      </option>
                    ))
                  )}
                </select>
              </div>

              {pendingLobbyRegs.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 p-3">
                  <p className="text-xs font-bold text-amber-200">
                    Pending Join Requests ({pendingLobbyRegs.length}) — Click to Approve
                  </p>
                  {pendingLobbyRegs.map((reg) => (
                    <div key={reg.id ?? reg.team_id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-slate-200">
                        {reg.submitted_ff_ign || reg.teams?.team_name || 'Player'}{' '}
                        {reg.submitted_ff_uid ? `(${reg.submitted_ff_uid})` : ''}
                        {reg.seat_number ? ` • Seat #${reg.seat_number}` : ''}
                      </span>
                      {reg.id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={busy}
                          className="h-7 px-2 text-[11px]"
                          onClick={() => quickApproveReg(reg.id!)}
                        >
                          <CheckCircle2 className="h-3 w-3 text-emerald-300" /> Approve
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                {eligibleTeams.length === 0 ? (
                  <div className="space-y-2 text-xs text-slate-400">
                    <p>No team registrations approved for this match yet.</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setActiveTab('seats')}
                    >
                      <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                      <span>Open Seat UID / Side Filler Instead</span>
                    </Button>
                  </div>
                ) : (
                  eligibleTeams.map((at) => (
                    <label key={at.id ?? at.team_id} className="flex items-center gap-2 text-sm text-slate-200">
                      <input
                        type="checkbox"
                        checked={selectedTeamIds.includes(at.team_id)}
                        onChange={(e) =>
                          setSelectedTeamIds((prev) =>
                            e.target.checked
                              ? [...prev, at.team_id]
                              : prev.filter((id) => id !== at.team_id)
                          )
                        }
                      />
                      <span>
                        {at.teams?.team_name || at.submitted_ff_ign || 'Squad'}
                        {at.seat_number ? ` (Seat #${at.seat_number})` : ''}
                      </span>
                    </label>
                  ))
                )}
              </div>
              <Button type="submit" disabled={busy || !assignMatchId || eligibleTeams.length === 0}>
                Assign Selected Teams
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
      )}

      {activeTab === 'matches' && (
      <Card>
        <CardHeader>
          <CardTitle>Created &amp; Scheduled Matches ({matches.length})</CardTitle>
          <CardDescription>
            Declare match winners &amp; confirm token release, pause with reason, edit Room ID/Password, or fill Seat UIDs.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {pauseMatchTarget && (
            <div className="space-y-3 rounded-xl border border-amber-400/50 bg-amber-500/10 p-4">
              <p className="text-sm font-bold text-amber-200">
                Pause Match #{pauseMatchTarget.match_number}: {pauseMatchTarget.title || pauseMatchTarget.tournaments?.title_en}
              </p>
              <Input
                value={pauseMatchReason}
                onChange={(e) => setPauseMatchReason(e.target.value)}
                placeholder="Enter reason (e.g. Custom room host delayed by 15 min / checking UIDs)..."
              />
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={pauseNotifyPlayers}
                  onChange={(e) => setPauseNotifyPlayers(e.target.checked)}
                />
                <span>Notify all ticket holders with this pause reason (In-App + Push)</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" disabled={busy} onClick={() => togglePauseMatch(pauseMatchTarget, true)}>
                  Confirm Pause with Reason
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setPauseMatchTarget(null);
                    setPauseMatchReason('');
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {cancelMatchTarget && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-display text-lg font-bold text-rose-200">
                    Cancel Match #{cancelMatchTarget.match_number}:{' '}
                    {cancelMatchTarget.title || cancelMatchTarget.tournaments?.title_en}
                  </p>
                  <p className="text-xs text-slate-300">
                    All assigned/registered participants will be notified immediately.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCancelMatchTarget(null);
                    setCancelMatchReason('');
                  }}
                >
                  Close
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="cancel-match-reason">Cancellation Reason *</Label>
                <Input
                  id="cancel-match-reason"
                  value={cancelMatchReason}
                  onChange={(e) => setCancelMatchReason(e.target.value)}
                  placeholder="e.g. Custom room server maintenance / low lobby count"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={refundOnCancel}
                  onChange={(e) => setRefundOnCancel(e.target.checked)}
                />
                <span>Automatically refund verified A &amp; AR Token entry fees to player wallets</span>
              </label>
              <Button
                type="button"
                disabled={busy || cancelMatchReason.trim().length < 3}
                className="bg-rose-600 text-white hover:bg-rose-500"
                onClick={async () => {
                  setBusy(true);
                  try {
                    const res = await fetch('/api/v1/admin/matches', {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        match_id: cancelMatchTarget.id,
                        reason: cancelMatchReason.trim(),
                        refund_registrations: refundOnCancel,
                      }),
                    });
                    const data = await res.json();
                    if (!res.ok) {
                      toast.error(data.error || 'Could not cancel match');
                      return;
                    }
                    const refundedCount = data.cancelled?.refunded_count ?? 0;
                    toast.success(`Match cancelled! Refunded ${refundedCount} paid token registration(s).`);
                    setCancelMatchTarget(null);
                    setCancelMatchReason('');
                    router.refresh();
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <XCircle className="h-4 w-4" />
                <span>{busy ? 'Cancelling...' : 'Confirm Match Cancellation'}</span>
              </Button>
            </div>
          )}

          {matches.map((m) => {
            const pState = pauseStatesMap[`match:${m.id}`] ?? pauseStatesMap[`tournament:${m.tournament_id}`];
            const isPaused = Boolean(pState?.isPaused);
            return (
            <div
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-4 py-3 text-sm"
            >
              <div>
                <p className="font-semibold text-white">
                  {m.title || m.tournaments?.title_en} — Match #{m.match_number} ({m.map})
                </p>
                <p className="text-xs text-slate-400">
                  {m.game_mode ? `${m.game_mode.toUpperCase()} • ` : ''}
                  Entry: {m.entry_fee ? `${m.entry_fee} Tokens` : 'FREE'} • Prize: {m.winning_prize_tokens ?? 0} Tokens •{' '}
                  {new Date(m.scheduled_at).toLocaleString()}
                </p>
                {isPaused && pState?.reason && (
                  <p className="mt-1 text-xs font-semibold text-amber-300">
                    Paused Reason: {pState.reason}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {roomSecretsMap[m.id] && (
                  <Badge variant="purple">
                    Room ID: {roomSecretsMap[m.id].room_id}
                  </Badge>
                )}
                {isPaused && <Badge variant="warning">PAUSED</Badge>}
                <Badge variant={m.status === 'cancelled' ? 'danger' : m.status === 'completed' ? 'success' : 'warning'}>
                  {m.status}
                </Badge>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setWinnerTarget(m)}
                  className="border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                >
                  <Trophy className="h-3.5 w-3.5 text-amber-300" />
                  <span>Declare Win &amp; Release Tokens</span>
                </Button>
                {isPaused ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => togglePauseMatch(m, false)}
                  >
                    <PlayCircle className="h-3.5 w-3.5 text-emerald-300" />
                    <span>Resume</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setPauseMatchTarget(m);
                      setPauseMatchReason('');
                    }}
                  >
                    <PauseCircle className="h-3.5 w-3.5 text-amber-300" />
                    <span>Pause (Reason)</span>
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingMatchId(m.id);
                    setTournamentId(m.tournament_id);
                    setMatchNumber(m.match_number);
                    setTitle(m.title ?? '');
                    setGameMode((m.game_mode ?? 'custom') as GameMode);
                    setMode((m.mode ?? 'squad') as TournamentMode);
                    setCustomTeamSize(m.custom_team_size ?? 4);
                    setIsTeamVsTeam(Boolean(m.is_team_vs_team));
                    setEntryFee(m.entry_fee ?? 0);
                    setWinningPrizeTokens(m.winning_prize_tokens ?? 0);
                    setPaymentQrUrl(m.payment_qr_url ?? '');
                    setPosterUrl(m.poster_url ?? '/images/posters/bermuda-royale.svg');
                    setIconUrl(m.icon_url ?? '/icons/favicon.svg');
                    setRulesEn(m.rules_en ?? '');
                    setHighlightsEn(m.highlights_en ?? '');
                    setMap(m.map);
                    setScheduledAt(toLocalInputValue(new Date(m.scheduled_at).getTime()));
                    setRoomReleaseAt(
                      m.room_release_at
                        ? toLocalInputValue(new Date(m.room_release_at).getTime())
                        : twentyMinutesBefore(toLocalInputValue(new Date(m.scheduled_at).getTime()))
                    );
                    setStatus(m.status);
                    const saved = roomSecretsMap[m.id];
                    setCreateRoomId(saved?.room_id ?? '');
                    setCreateRoomPassword(saved?.room_password ?? '');
                    setActiveTab('create');
                  }}
                >
                  <Pencil className="h-3.5 w-3.5 text-amber-300" />
                  <span>Edit / Room ID</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSeatTournamentId(m.tournament_id);
                    setSeatMatchId(m.id);
                    setActiveTab('seats');
                  }}
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-cyan-400" />
                  <span>Fill UIDs / Sides</span>
                </Button>
                {m.status !== 'cancelled' && m.status !== 'completed' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="border-rose-500/45 text-xs text-rose-300 hover:bg-rose-500/15"
                    onClick={() => {
                      setCancelMatchTarget(m);
                      setCancelMatchReason('');
                      setRefundOnCancel(true);
                    }}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Cancel Match</span>
                  </Button>
                )}
              </div>
            </div>
            );
          })}
        </CardContent>
      </Card>
      )}

      <ConfirmActionDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant}
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={async () => {
          if (!confirmState) return;
          await confirmState.onConfirm();
          setConfirmState(null);
        }}
      />
    </div>
  );
}
