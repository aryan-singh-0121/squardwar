'use client';

/**
 * File: src/components/tournament/match-room-seat-grid.tsx
 * Kya Kam Hai (Job): Tournament UI component (match-room-seat-grid) managing cards, filters, countdowns, or seat maps.
 * Controls Features: Room seat booking, Team A/B selection & seat switching, UPI QR top-up / withdrawal processing & proof flow.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: RoomSpecSummary, MatchRoomSeatGrid.
 * Endpoints: /api/v1/tournaments/report.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Copy, Flag, Gamepad2, Lock, MapPin, ShieldCheck, Swords, Trophy, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import type { RoomSeatEntry } from '@/features/tournaments/service';
import { ARENAX_CHARACTERS, optimizeStaticAssetPath } from '@/lib/utilities/posters';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export interface RoomSpecSummary {
  title?: string;
  map?: string;
  bannerUrl?: string | null;
  mode?: string;
  gameMode?: string;
  entryFee?: number;
  winningPrizeTokens?: number;
  killPoints?: number;
  roomCode?: string;
}

function defaultSideForSeat(seatNumber: number): 'ally' | 'enemy' {
  return seatNumber % 2 === 1 ? 'ally' : 'enemy';
}

export function MatchRoomSeatGrid({
  maximumSlots,
  roomSeats,
  isTeamVsTeam = false,
  currentUserId,
  interactive = false,
  selectedSeat = null,
  onSelectSeat,
  onPickSeatTrigger,
  onSwitchSeatTrigger,
  switchingToSeat = null,
  roomInfo,
  compact = false,
  showRoomSidebar = false,
  tournamentId,
  startAtIso,
  registrationOpen = true,
  isJoined = false,
  reportedUserIds = [],
  onReportSubmitted,
}: {
  maximumSlots: number;
  roomSeats: RoomSeatEntry[];
  isTeamVsTeam?: boolean;
  currentUserId?: string;
  interactive?: boolean;
  selectedSeat?: number | null;
  onSelectSeat?: (seatNumber: number) => void;
  onPickSeatTrigger?: (seatNumber: number) => void;
  onSwitchSeatTrigger?: (seatNumber: number) => void;
  switchingToSeat?: number | null;
  roomInfo?: RoomSpecSummary;
  compact?: boolean;
  showRoomSidebar?: boolean;
  tournamentId?: string;
  startAtIso?: string | null;
  registrationOpen?: boolean;
  isJoined?: boolean;
  reportedUserIds?: string[];
  onReportSubmitted?: (reportedUserId: string) => void;
}) {
  const [sideFilter, setSideFilter] = useState<'all' | 'ally' | 'enemy'>('all');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [reportTarget, setReportTarget] = useState<RoomSeatEntry | null>(null);
  const [reportCategory, setReportCategory] = useState<
    'cheating_hack' | 'teaming_unfair' | 'abusive_behavior' | 'fake_uid_impersonation' | 'no_show_griefing' | 'other'
  >('cheating_hack');
  const [reportReason, setReportReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [localReportedIds, setLocalReportedIds] = useState<string[]>([]);

  useEffect(() => {
    const t = setTimeout(() => setNowMs(Date.now()), 0);
    const interval = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => {
      clearTimeout(t);
      clearInterval(interval);
    };
  }, []);

  const reportWindowOpen = useMemo(() => {
    if (!startAtIso) return false;
    const startMs = Date.parse(startAtIso);
    if (!Number.isFinite(startMs)) return false;
    return nowMs >= startMs + 10 * 60_000;
  }, [nowMs, startAtIso]);

  const reportedSet = useMemo(
    () => new Set([...reportedUserIds, ...localReportedIds]),
    [reportedUserIds, localReportedIds]
  );

  const submitPlayerReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tournamentId || !reportTarget?.captain_id) return;
    if (reportReason.trim().length < 5) {
      toast.error('Please enter a short reason (at least 5 characters).');
      return;
    }

    setReportBusy(true);
    try {
      const res = await fetch('/api/v1/tournaments/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId,
          reportedUserId: reportTarget.captain_id,
          reportedSeatNumber: reportTarget.seat_number ?? null,
          reportedFfUid: reportTarget.player_uid ?? '',
          reportedFfIgn: reportTarget.player_ign ?? reportTarget.team_name ?? '',
          reasonCategory: reportCategory,
          reasonDetail: reportReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not submit player report');
        return;
      }
      const targetUid = String(reportTarget.captain_id);
      setLocalReportedIds((prev) => [...prev, targetUid]);
      onReportSubmitted?.(targetUid);
      setReportTarget(null);
      setReportReason('');
      toast.success('Player report sent to Admin for review.');
    } finally {
      setReportBusy(false);
    }
  };

  const seatMap = useMemo(() => {
    const map = new Map<number, RoomSeatEntry>();
    const unnumbered: RoomSeatEntry[] = [];

    for (const entry of roomSeats) {
      if (entry.seat_number && entry.seat_number >= 1 && !map.has(entry.seat_number)) {
        map.set(entry.seat_number, entry);
      } else {
        unnumbered.push(entry);
      }
    }

    let nextFallback = 1;
    for (const entry of unnumbered) {
      while (map.has(nextFallback) && nextFallback <= maximumSlots) {
        nextFallback += 1;
      }
      if (nextFallback <= maximumSlots) {
        map.set(nextFallback, entry);
      }
    }
    return map;
  }, [roomSeats, maximumSlots]);

  const slotCount = Math.max(1, Math.min(maximumSlots, 64));
  const seats = Array.from({ length: slotCount }, (_, i) => i + 1);
  const occupiedCount = seatMap.size;
  const openCount = Math.max(0, slotCount - occupiedCount);
  const showSidebar = Boolean(roomInfo && !compact && showRoomSidebar);
  const resolvedBanner = optimizeStaticAssetPath(roomInfo?.bannerUrl) || '/images/hero-arena-bg.webp';
  const isBrSeatOnly =
    !isTeamVsTeam &&
    (slotCount > 12 || roomInfo?.gameMode === 'br_rank' || roomInfo?.gameMode === 'battle_royale');

  // Detect which side the signed-in user belongs to so we label "YOUR SIDE" vs "ENEMY SIDE"
  const mySeat = useMemo(() => {
    if (!currentUserId) return null;
    for (const [seatNum, entry] of seatMap.entries()) {
      if (entry.captain_id === currentUserId) {
        return {
          seatNum,
          side: entry.team_side ?? defaultSideForSeat(seatNum),
        };
      }
    }
    return null;
  }, [currentUserId, seatMap]);

  const leftSideLabel = mySeat?.side === 'ally' ? '★ YOUR SIDE (TEAM A)' : mySeat?.side === 'enemy' ? '⚔ ENEMY SIDE (TEAM A)' : 'TEAM A • SIDE 1';
  const rightSideLabel = mySeat?.side === 'enemy' ? '★ YOUR SIDE (TEAM B)' : mySeat?.side === 'ally' ? '⚔ ENEMY SIDE (TEAM B)' : 'TEAM B • ENEMY SIDE';

  const getSeatSide = (seatNum: number, occupied?: RoomSeatEntry): 'ally' | 'enemy' =>
    occupied?.team_side ?? defaultSideForSeat(seatNum);

  const visibleSeats = useMemo(() => {
    if (isBrSeatOnly || sideFilter === 'all') return seats;
    return seats.filter((s) => getSeatSide(s, seatMap.get(s)) === sideFilter);
  }, [isBrSeatOnly, seats, sideFilter, seatMap]);

  return (
    <div className="overflow-hidden rounded-xl border border-amber-400/40 bg-[#14171f] shadow-[0_20px_50px_rgba(0,0,0,0.6)]">
      {/* Free Fire Custom Room Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-[#1c202b] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-4 w-1 shrink-0 rounded-full bg-amber-400" />
          <p className="truncate font-display text-sm font-bold uppercase tracking-wider text-white sm:text-base">
            {roomInfo?.title ? `${roomInfo.title} ROOM` : 'MATCH ROOM LOBBY'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
          <span className={registrationOpen ? 'text-amber-300' : 'text-slate-300'}>
            {registrationOpen ? `OPEN SEATS (${openCount}/${slotCount})` : `SEATS (${occupiedCount}/${slotCount})`}
          </span>
          {interactive && selectedSeat ? (
            <span className="rounded border border-amber-400 bg-amber-400/20 px-2 py-0.5 font-mono text-amber-200">
              SELECTED #{selectedSeat}
            </span>
          ) : null}
        </div>
      </div>

      <div className={showSidebar ? 'grid lg:grid-cols-12' : ''}>
        {/* Left Room Info Panel matching Free Fire Custom Lobby */}
        {showSidebar && roomInfo && (
          <aside className="flex flex-col justify-between border-b border-slate-800 bg-[#191c25] p-3.5 lg:col-span-4 lg:border-r lg:border-b-0">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-mono font-bold text-amber-300">
                  <Lock className="h-3.5 w-3.5 text-amber-400" />
                  <span>{roomInfo.roomCode || 'ROOM SECURED'}</span>
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                  {occupiedCount}/{slotCount} LOCKED
                </span>
              </div>

              <div className="relative h-24 w-full overflow-hidden rounded-lg border border-slate-700/80 bg-slate-950">
                <img
                  src={resolvedBanner}
                  alt={roomInfo.map || 'Arena Map'}
                  width={360}
                  height={160}
                  className="h-full w-full object-cover opacity-85"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-2.5 py-1.5 text-center">
                  <span className="font-display text-xs font-extrabold uppercase tracking-widest text-white">
                    {roomInfo.map || 'BERMUDA'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-amber-300/90">Room Mode:</span>
                  <span className="font-bold uppercase text-white">
                    {isTeamVsTeam ? 'TEAM VS TEAM' : roomInfo.gameMode?.replace(/_/g, ' ') || 'CUSTOM'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-amber-300/90">Room Type:</span>
                  <span className="font-bold uppercase text-white">
                    {(roomInfo.mode || 'SOLO').toUpperCase()} ({occupiedCount}/{slotCount})
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-amber-300/90">Entry Fee:</span>
                  <span className="font-mono font-bold text-emerald-300">
                    {(roomInfo.entryFee ?? 0) > 0 ? `${roomInfo.entryFee} TOKENS` : 'FREE ENTRY'}
                  </span>
                </div>
              </div>

              <div className="border-t border-slate-700/70 pt-2.5">
                <p className="mb-2 font-display text-[11px] font-extrabold uppercase tracking-widest text-amber-400">
                  MATCH ROOM RULES
                </p>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">UID Verify</span>
                    <span className="font-bold text-white">YES</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Seat Switch</span>
                    <span className="font-bold text-emerald-300">OPEN SLOTS</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Kill Pts</span>
                    <span className="font-bold text-white">+{roomInfo.killPoints ?? 1}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Room Unlock</span>
                    <span className="font-bold text-white">20m PRE</span>
                  </div>
                </div>
              </div>
            </div>

            {(roomInfo.winningPrizeTokens ?? 0) > 0 && (
              <div className="mt-3 flex items-center justify-between rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-amber-200">
                  <Trophy className="h-3.5 w-3.5 text-amber-400" />
                  Prize Pool
                </span>
                <span className="font-mono font-extrabold text-amber-300">
                  {roomInfo.winningPrizeTokens} A
                </span>
              </div>
            )}
          </aside>
        )}

        {/* Right Side-by-Side Free Fire Custom Room Seat Table (Side A / Ally vs Side B / Enemy) */}
        <div className={showSidebar ? 'flex flex-col justify-between p-3 lg:col-span-8' : 'p-2.5'}>
          {!isBrSeatOnly && (
          <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="grid flex-1 grid-cols-2 gap-1.5 text-[10px] font-extrabold uppercase tracking-wider">
              <div
                className={`flex items-center justify-center gap-1 rounded border px-2 py-1.5 ${
                  mySeat?.side === 'ally'
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                }`}
              >
                <ShieldCheck className="h-3 w-3 shrink-0" />
                <span className="truncate">{leftSideLabel}</span>
              </div>
              <div
                className={`flex items-center justify-center gap-1 rounded border px-2 py-1.5 ${
                  mySeat?.side === 'enemy'
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
                }`}
              >
                <Swords className="h-3 w-3 shrink-0" />
                <span className="truncate">{rightSideLabel}</span>
              </div>
            </div>

            {!compact && slotCount > 2 && (
              <div className="grid grid-cols-3 gap-1.5 text-[10px] font-bold sm:flex sm:items-center sm:gap-1">
                {(['all', 'ally', 'enemy'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setSideFilter(tab)}
                    className={`cursor-pointer rounded border px-2.5 py-1.5 uppercase transition ${
                      sideFilter === tab
                        ? 'border-amber-400 bg-amber-400 text-slate-950'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    {tab === 'all' ? 'All' : tab === 'ally' ? 'Side A' : 'Enemy B'}
                  </button>
                ))}
              </div>
            )}
          </div>
          )}

          <div
            className={`grid auto-rows-[minmax(44px,auto)] grid-cols-1 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2 ${
              compact ? 'max-h-[264px]' : 'max-h-[420px]'
            }`}
          >
            {visibleSeats.map((seatNum) => {
              const occupied = seatMap.get(seatNum);
              const isMine = Boolean(occupied && currentUserId && occupied.captain_id === currentUserId);
              const seatSide = getSeatSide(seatNum, occupied);
              const isSelected = interactive && !occupied && selectedSeat === seatNum;
              const isSwitchingMode = Boolean(mySeat && !occupied && onSwitchSeatTrigger);
              const isClickableOpen =
                !occupied &&
                (interactive || isSwitchingMode || (!mySeat && Boolean(onPickSeatTrigger)));
              const sideBadgeColor = isBrSeatOnly
                ? 'border-amber-400/45 text-amber-300 bg-amber-500/10'
                : seatSide === 'enemy'
                  ? 'border-rose-400/50 text-rose-300 bg-rose-500/10'
                  : 'border-cyan-400/50 text-cyan-300 bg-cyan-500/10';

              if (occupied) {
                const displayName = occupied.player_ign || occupied.team_name || 'Player';
                const characterFallbacks = Object.values(ARENAX_CHARACTERS);
                const fallbackAvatar = characterFallbacks[(seatNum - 1) % characterFallbacks.length];
                const avatarSrc = optimizeStaticAssetPath(occupied.avatar_url) || fallbackAvatar;
                const userIdLabel = occupied.username
                  ? `@${occupied.username}`
                  : occupied.team_tag
                    ? `[${occupied.team_tag}]`
                    : '';
                return (
                  <div
                    key={seatNum}
                    className={`flex min-h-[54px] items-stretch overflow-hidden rounded-md border transition ${
                      isMine
                        ? 'border-emerald-400/85 bg-gradient-to-r from-emerald-500/20 via-[#10231e] to-[#0f1722] shadow-[0_0_16px_rgba(16,185,129,0.22)]'
                        : isBrSeatOnly
                          ? 'border-slate-700/80 bg-[#1a1f29]'
                          : seatSide === 'enemy'
                            ? 'border-rose-500/40 bg-gradient-to-r from-[#271b24] to-[#1a151d]'
                            : 'border-cyan-500/40 bg-gradient-to-r from-[#172433] to-[#131a24]'
                    }`}
                  >
                    <div
                      className={`flex w-10 shrink-0 items-center justify-center border-r font-mono text-sm font-black tabular-nums ${
                        isMine
                          ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                          : isBrSeatOnly
                            ? 'border-slate-700 bg-[#141821] text-amber-200'
                            : seatSide === 'enemy'
                              ? 'border-rose-400/50 bg-[#171218] text-rose-200'
                              : 'border-cyan-400/50 bg-[#141a22] text-cyan-200'
                      }`}
                    >
                      {seatNum}
                    </div>
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2.5 py-1.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <div
                          className={`h-8 w-8 shrink-0 overflow-hidden rounded-md border bg-slate-950 ${
                            isMine
                              ? 'border-emerald-400/70'
                              : seatSide === 'enemy' && !isBrSeatOnly
                                ? 'border-rose-400/50'
                                : 'border-amber-400/50'
                          }`}
                        >
                          <img
                            src={avatarSrc}
                            alt={displayName}
                            width={32}
                            height={32}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1">
                            <p className="truncate font-display text-xs font-bold tracking-wide text-white sm:text-sm">
                              {displayName}
                            </p>
                            {occupied.player_uid && (
                              <span
                                title="Auto-verified Free Fire player"
                                className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-500/15 px-1 py-0.5 font-mono text-[9px] font-bold text-emerald-300"
                              >
                                <ShieldCheck className="h-2.5 w-2.5" />
                              </span>
                            )}
                            {typeof occupied.player_level === 'number' && occupied.player_level > 0 && (
                              <span className="shrink-0 rounded border border-amber-400/35 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200">
                                Lv.{occupied.player_level}
                              </span>
                            )}
                            {userIdLabel && (
                              <span className="hidden truncate rounded bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-slate-300 sm:inline">
                                {userIdLabel}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 truncate font-mono text-[10px] text-amber-300/95">
                            <Gamepad2 className="h-3 w-3 shrink-0 text-amber-400" />
                            {occupied.player_uid ? (
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(occupied.player_uid);
                                  toast.success(`UID copied: ${occupied.player_uid}`);
                                }}
                                title="Click to copy Free Fire UID"
                                className="inline-flex cursor-pointer items-center gap-1 rounded px-0.5 text-left transition hover:bg-amber-400/15 hover:text-amber-200"
                              >
                                <span>UID: {occupied.player_uid}</span>
                                <Copy className="h-2.5 w-2.5 opacity-75" />
                              </button>
                            ) : (
                              <span>{occupied.team_name}</span>
                            )}
                            {userIdLabel && (
                              <span className="truncate text-cyan-300/85 sm:hidden">{userIdLabel}</span>
                            )}
                            {occupied.roster_players && occupied.roster_players.length > 1
                              ? ` • +${occupied.roster_players.length - 1}`
                              : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isJoined && !isMine && occupied.captain_id && tournamentId && reportWindowOpen && (
                          reportedSet.has(occupied.captain_id) ? (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-300">
                              Reported
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setReportTarget(occupied);
                                setReportCategory('cheating_hack');
                                setReportReason('');
                              }}
                              title="Report this player"
                              className="inline-flex cursor-pointer items-center gap-1 rounded border border-rose-500/50 bg-rose-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-rose-200 transition hover:bg-rose-500/30"
                            >
                              <Flag className="h-2.5 w-2.5" />
                              Report
                            </button>
                          )
                        )}
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                            isMine
                              ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                              : sideBadgeColor
                          }`}
                        >
                          <Lock className="h-2.5 w-2.5" />
                          {isMine ? 'YOU' : isBrSeatOnly ? 'JOINED' : seatSide === 'enemy' ? 'ENEMY' : 'SIDE A'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }

              if (isClickableOpen) {
                const isTargetBusy = switchingToSeat === seatNum;
                return (
                  <button
                    key={seatNum}
                    type="button"
                    disabled={switchingToSeat !== null}
                    onClick={() => {
                      if (isSwitchingMode && onSwitchSeatTrigger) {
                        onSwitchSeatTrigger(seatNum);
                        return;
                      }
                      if (onSelectSeat) onSelectSeat(seatNum);
                      if (onPickSeatTrigger) onPickSeatTrigger(seatNum);
                    }}
                    className={`group flex min-h-[54px] cursor-pointer items-stretch overflow-hidden rounded-md border text-left transition disabled:opacity-60 ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500/25 ring-1 ring-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.3)]'
                        : isBrSeatOnly
                          ? 'border-slate-700/80 bg-[#1b202b]/90 hover:border-amber-400/70 hover:bg-[#232938]'
                          : seatSide === 'enemy'
                            ? 'border-rose-400/35 bg-[#251f26]/90 hover:border-rose-400 hover:bg-[#31252e]'
                            : 'border-cyan-400/35 bg-[#1e2631]/90 hover:border-cyan-400 hover:bg-[#25303f]'
                    }`}
                  >
                    <div
                      className={`flex w-10 shrink-0 items-center justify-center border-r font-mono text-sm font-black tabular-nums transition ${
                        isSelected
                          ? 'border-amber-400 bg-amber-400 text-slate-950'
                          : isBrSeatOnly
                            ? 'border-slate-700 bg-[#151922] text-amber-200 group-hover:text-white'
                            : seatSide === 'enemy'
                              ? 'border-rose-400/45 bg-[#18141a] text-rose-200 group-hover:text-white'
                              : 'border-cyan-400/45 bg-[#141920] text-cyan-200 group-hover:text-white'
                      }`}
                    >
                      {seatNum}
                    </div>
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2.5 py-1.5">
                      <span
                        className={`truncate text-xs font-semibold ${
                          isSelected ? 'text-amber-100' : 'text-slate-300 group-hover:text-white'
                        }`}
                      >
                        {isSelected
                          ? isTeamVsTeam
                            ? `Team Slot #${seatNum} Chosen`
                            : `Seat #${seatNum} Chosen`
                          : isSwitchingMode
                            ? isTargetBusy
                              ? `Switching to Seat #${seatNum}...`
                              : `Switch to Seat #${seatNum}`
                            : isBrSeatOnly
                              ? `Pick Seat #${seatNum}`
                              : `Join ${seatSide === 'enemy' ? 'Enemy Side' : 'Team A'}`}
                      </span>
                      {isSelected ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-400 px-1.5 py-0.5 font-mono text-[9px] font-black uppercase text-slate-950">
                          <CheckCircle2 className="h-2.5 w-2.5" /> PICKED
                        </span>
                      ) : isSwitchingMode ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded border border-cyan-400/50 bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-cyan-200">
                          <ArrowLeftRight className="h-2.5 w-2.5" /> SWITCH
                        </span>
                      ) : (
                        <span className="shrink-0 font-mono text-[10px] font-bold uppercase text-emerald-300 opacity-85 group-hover:opacity-100">
                          OPEN
                        </span>
                      )}
                    </div>
                  </button>
                );
              }

              return (
                <div
                  key={seatNum}
                  className="flex min-h-[44px] items-stretch overflow-hidden rounded border border-[#b89b5e]/35 bg-[#222630]/80"
                >
                  <div className="flex w-10 shrink-0 items-center justify-center border-r border-[#b89b5e]/45 bg-[#171a22] font-mono text-sm font-black tabular-nums text-slate-200">
                    {seatNum}
                  </div>
                  <div className="flex flex-1 items-center justify-between px-2.5 py-1.5">
                    <span className="text-xs text-slate-400">
                      {registrationOpen
                        ? isBrSeatOnly
                          ? `Open Seat #${seatNum}`
                          : `Empty (${seatSide === 'enemy' ? 'Side B' : 'Side A'})`
                        : isBrSeatOnly
                          ? `Seat #${seatNum}`
                          : `${seatSide === 'enemy' ? 'Side B' : 'Side A'} — Empty`}
                    </span>
                    {registrationOpen && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-emerald-300/80">
                        <ShieldCheck className="h-3 w-3" /> OPEN
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Custom Room Status Footer */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-mono">
              <Users className="h-3.5 w-3.5 text-amber-400" />
              <span>
                FILLED: <strong className="text-white">{occupiedCount}</strong> / {slotCount}
              </span>
            </span>
            {registrationOpen && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-cyan-400" />
                <span>{mySeat ? 'Tap any OPEN seat to switch instantly' : 'Choose your seat & verify FF UID'}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {reportTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={submitPlayerReport}
            className="w-full max-w-md space-y-4 rounded-2xl border border-rose-500/40 bg-[#0B101C] p-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="flex items-center gap-1.5 font-display text-lg font-bold text-white">
                  <Flag className="h-4 w-4 text-rose-400" />
                  <span>Report Player: {reportTarget.player_ign || reportTarget.team_name}</span>
                </p>
                <p className="mt-0.5 font-mono text-xs text-slate-400">
                  {reportTarget.username ? `@${reportTarget.username}` : 'Player'} • UID: {reportTarget.player_uid || 'N/A'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Report Reason Category *</label>
              <select
                value={reportCategory}
                onChange={(e) => setReportCategory(e.target.value as typeof reportCategory)}
                className="h-10 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-white"
              >
                <option value="cheating_hack">Cheating / Aimbot / Wallhack</option>
                <option value="teaming_unfair">Teaming / Unfair Play</option>
                <option value="abusive_behavior">Abusive / Toxic Behavior</option>
                <option value="fake_uid_impersonation">Fake Free Fire UID / Wrong Account</option>
                <option value="no_show_griefing">Match Griefing / Rule Violation</option>
                <option value="other">Other Reason</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Describe Reason / Details *</label>
              <Textarea
                rows={3}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                required
                minLength={5}
                maxLength={600}
                placeholder="Write clear reason (round/kill details, unfair play, etc.)..."
              />
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setReportTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" size="sm" disabled={reportBusy}>
                {reportBusy ? 'Submitting...' : 'Submit Report'}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
