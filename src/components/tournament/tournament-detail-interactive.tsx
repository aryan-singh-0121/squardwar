'use client';

/**
 * File: src/components/tournament/tournament-detail-interactive.tsx
 * Kya Kam Hai (Job): Tournament UI component (tournament-detail-interactive) managing cards, filters, countdowns, or seat maps.
 * Controls Features: Room seat booking, Team A/B selection & seat switching.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: TournamentDetailAccessProvider, TournamentDetailActionSlot, TournamentRoomAccessSlot, TournamentSeatsHint, TournamentSeatMapSlot.
 * Endpoints: /api/v1/tournaments/my-access.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import dynamic from 'next/dynamic';
import type { PlayerRoomAccessView } from '@/features/tournaments/room-access';
import type { RoomSeatEntry } from '@/features/tournaments/service';
import type { GameMode, TournamentMode } from '@/types/database';
import { QuickEnrollModal } from '@/components/tournament/quick-enroll-modal';
import { InteractiveRoomSeatMap } from '@/components/tournament/interactive-room-seat-map';
import type { RoomSpecSummary } from '@/components/tournament/match-room-seat-grid';
import { Button } from '@/components/ui/button';

const TournamentRoomAccessCard = dynamic(
  () =>
    import('@/components/tournament/tournament-room-access-card').then(
      (m) => m.TournamentRoomAccessCard
    ),
  { ssr: false }
);

interface TournamentPlayerState {
  isSignedIn: boolean;
  userId?: string;
  defaultUid: string;
  defaultIgn: string;
  defaultFfLevel: number | null;
  defaultABalance: number | null;
  defaultArBalance: number | null;
  roomAccess: PlayerRoomAccessView | null;
}

const DEFAULT_STATE: TournamentPlayerState = {
  isSignedIn: false,
  userId: undefined,
  defaultUid: '',
  defaultIgn: '',
  defaultFfLevel: null,
  defaultABalance: null,
  defaultArBalance: null,
  roomAccess: null,
};

const TournamentAccessContext = createContext<TournamentPlayerState>(DEFAULT_STATE);

function hasSbAuthCookie(): boolean {
  if (typeof document === 'undefined') return false;
  return /(?:^|;\s*)(?:sb-[^=;\s]*=[^;\s]+)/.test(document.cookie);
}

function readCachedPlayerIdentity(): Partial<TournamentPlayerState> | null {
  try {
    const raw = localStorage.getItem('sqw_device_cache_v1');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      user?: {
        loggedIn?: boolean;
        id?: string;
        freefireUid?: string;
        gameNickname?: string;
      } | null;
    };
    if (!parsed?.user?.loggedIn || !parsed.user.id) return null;
    return {
      isSignedIn: true,
      userId: parsed.user.id,
      defaultUid: parsed.user.freefireUid ?? '',
      defaultIgn: parsed.user.gameNickname ?? '',
    };
  } catch {
    return null;
  }
}

export function TournamentDetailAccessProvider({
  tournamentId,
  children,
}: {
  tournamentId: string;
  children: ReactNode;
}) {
  const [state, setState] = useState<TournamentPlayerState>(DEFAULT_STATE);

  const loadAccess = useCallback(async () => {
    if (!hasSbAuthCookie()) {
      setState(DEFAULT_STATE);
      return;
    }

    const cached = readCachedPlayerIdentity();
    if (cached) {
      setState((prev) => ({ ...prev, ...cached }));
    } else {
      setState((prev) => ({ ...prev, isSignedIn: true }));
    }

    try {
      const res = await fetch(
        `/api/v1/tournaments/my-access?tournamentId=${encodeURIComponent(tournamentId)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      const data = (await res.json()) as {
        isSignedIn?: boolean;
        userId?: string | null;
        profile?: {
          freefireUid?: string;
          gameNickname?: string;
          ffLevel?: number | null;
        } | null;
        walletBalance?: {
          aBalance?: number;
          arBalance?: number;
        } | null;
        roomAccess?: PlayerRoomAccessView | null;
      };
      setState({
        isSignedIn: Boolean(data.isSignedIn),
        userId: data.userId ?? undefined,
        defaultUid: data.profile?.freefireUid ?? '',
        defaultIgn: data.profile?.gameNickname ?? '',
        defaultFfLevel: typeof data.profile?.ffLevel === 'number' ? data.profile.ffLevel : null,
        defaultABalance: typeof data.walletBalance?.aBalance === 'number' ? data.walletBalance.aBalance : null,
        defaultArBalance: typeof data.walletBalance?.arBalance === 'number' ? data.walletBalance.arBalance : null,
        roomAccess: data.roomAccess ?? null,
      });
    } catch {
      // Ignore transient network errors cleanly
    }
  }, [tournamentId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAccess();
    }, 0);
    const onRefreshAccess = () => {
      void loadAccess();
    };
    window.addEventListener('arenax:session-changed', onRefreshAccess);
    window.addEventListener('arenax:tournament-joined', onRefreshAccess);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('arenax:session-changed', onRefreshAccess);
      window.removeEventListener('arenax:tournament-joined', onRefreshAccess);
    };
  }, [loadAccess]);

  return (
    <TournamentAccessContext.Provider value={state}>
      {children}
    </TournamentAccessContext.Provider>
  );
}

export function TournamentDetailActionSlot({
  canRegister,
  hasStarted = false,
  isPaused,
  pauseReason,
  disabledLabel,
  tournamentId,
  tournamentSlug,
  tournamentTitle,
  mode,
  gameMode,
  mapName,
  bannerUrl,
  killPoints,
  isTeamVsTeam,
  teamSize,
  maximumSlots,
  perKillTokens,
  roomSeats,
  entryFee,
  winningPrizeTokens,
  locale,
}: {
  canRegister: boolean;
  hasStarted?: boolean;
  isPaused: boolean;
  pauseReason?: string | null;
  disabledLabel: string;
  tournamentId: string;
  tournamentSlug: string;
  tournamentTitle: string;
  mode: TournamentMode;
  gameMode: GameMode;
  mapName: string;
  bannerUrl: string;
  killPoints: number;
  isTeamVsTeam: boolean;
  teamSize: number;
  maximumSlots: number;
  perKillTokens: number;
  roomSeats: RoomSeatEntry[];
  entryFee: number;
  winningPrizeTokens: number;
  locale: string;
}) {
  const player = useContext(TournamentAccessContext);

  if (!canRegister) {
    if (hasStarted) return null;
    return (
      <div className="w-full space-y-1.5 sm:w-auto">
        <Button size="lg" variant="secondary" disabled className="w-full sm:w-auto">
          {disabledLabel}
        </Button>
        {isPaused && pauseReason && (
          <p className="text-xs text-amber-200">{pauseReason}</p>
        )}
      </div>
    );
  }

  return (
    <QuickEnrollModal
      tournamentId={tournamentId}
      tournamentSlug={tournamentSlug}
      tournamentTitle={tournamentTitle}
      mode={mode}
      gameMode={gameMode}
      mapName={mapName}
      bannerUrl={bannerUrl}
      killPoints={killPoints}
      isTeamVsTeam={isTeamVsTeam}
      teamSize={teamSize}
      maximumSlots={maximumSlots}
      perKillTokens={perKillTokens}
      roomSeats={roomSeats}
      entryFee={entryFee}
      winningPrizeTokens={winningPrizeTokens}
      isSignedIn={player.isSignedIn}
      locale={locale}
      defaultIgn={player.defaultIgn}
      defaultUid={player.defaultUid}
      defaultFfLevel={player.defaultFfLevel}
      defaultABalance={player.defaultABalance}
      defaultArBalance={player.defaultArBalance}
      userId={player.userId}
    />
  );
}

export function TournamentRoomAccessSlot({
  timezone,
  locale,
}: {
  timezone: string;
  locale: string;
}) {
  const player = useContext(TournamentAccessContext);
  if (!player.roomAccess || !player.roomAccess.isJoined) return null;

  return (
    <TournamentRoomAccessCard
      access={player.roomAccess}
      timezone={timezone}
      locale={locale}
    />
  );
}

export function TournamentSeatsHint({
  roomSeats,
  canRegister = true,
}: {
  roomSeats: RoomSeatEntry[];
  canRegister?: boolean;
}) {
  const player = useContext(TournamentAccessContext);
  if (!canRegister) return null;
  const joined = Boolean(player.userId && roomSeats.some((s) => s.captain_id === player.userId));
  return (
    <span className="font-mono text-xs text-cyan-300">
      {joined ? 'Tap any OPEN seat to switch' : 'Tap any OPEN seat to join'}
    </span>
  );
}

export function TournamentSeatMapSlot({
  tournamentId,
  tournamentSlug,
  locale,
  canRegister,
  maximumSlots,
  roomSeats,
  isTeamVsTeam,
  roomInfo,
  startAtIso,
}: {
  tournamentId: string;
  tournamentSlug: string;
  locale: string;
  canRegister: boolean;
  maximumSlots: number;
  roomSeats: RoomSeatEntry[];
  isTeamVsTeam: boolean;
  roomInfo: RoomSpecSummary;
  startAtIso?: string | null;
}) {
  const player = useContext(TournamentAccessContext);
  return (
    <InteractiveRoomSeatMap
      tournamentId={tournamentId}
      tournamentSlug={tournamentSlug}
      locale={locale}
      canRegister={canRegister}
      isSignedIn={player.isSignedIn}
      maximumSlots={maximumSlots}
      roomSeats={roomSeats}
      isTeamVsTeam={isTeamVsTeam}
      currentUserId={player.userId}
      startAtIso={startAtIso}
      roomInfo={roomInfo}
    />
  );
}
