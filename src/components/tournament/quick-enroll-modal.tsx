'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Coins,
  Gamepad2,
  Lock,
  SearchCheck,
  ShieldCheck,
  Wallet,
  X,
  ArrowRight,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Link, useRouter } from '@/i18n/navigation';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import type { RoomSeatEntry } from '@/features/tournaments/service';
import { MatchRoomSeatGrid } from '@/components/tournament/match-room-seat-grid';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';

export function QuickEnrollModal({
  tournamentId,
  tournamentSlug,
  tournamentTitle,
  mode,
  gameMode = 'custom',
  mapName = 'Bermuda',
  bannerUrl = null,
  killPoints = 1,
  isTeamVsTeam = false,
  teamSize = 4,
  maximumSlots = 48,
  perKillTokens = 0,
  roomSeats = [],
  entryFee,
  winningPrizeTokens,
  isSignedIn,
  locale,
  defaultIgn,
  defaultUid,
  defaultFfLevel = null,
  defaultABalance = null,
  defaultArBalance = null,
  userId,
}: {
  tournamentId: string;
  tournamentSlug: string;
  tournamentTitle: string;
  mode: string;
  gameMode?: string;
  mapName?: string;
  bannerUrl?: string | null;
  killPoints?: number;
  isTeamVsTeam?: boolean;
  teamSize?: number;
  maximumSlots?: number;
  perKillTokens?: number;
  roomSeats?: RoomSeatEntry[];
  entryFee: number;
  winningPrizeTokens: number;
  isSignedIn: boolean;
  locale: string;
  defaultIgn?: string;
  defaultUid?: string;
  defaultFfLevel?: number | null;
  defaultABalance?: number | null;
  defaultArBalance?: number | null;
  userId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const myLockedSeat = useMemo(
    () => (userId ? roomSeats.find((s) => s.captain_id === userId) ?? null : null),
    [roomSeats, userId]
  );
  const computeSideSeatPool = useMemo(() => {
    const taken = new Set(roomSeats.map((s) => s.seat_number).filter((n): n is number => Boolean(n)));
    const total = Math.max(1, maximumSlots);
    const sideAOpen: number[] = [];
    const sideBOpen: number[] = [];
    let sideATaken = 0;
    let sideBTaken = 0;
    for (let s = 1; s <= total; s += 1) {
      const isA = s % 2 === 1;
      if (taken.has(s)) {
        if (isA) sideATaken += 1;
        else sideBTaken += 1;
      } else if (isA) {
        sideAOpen.push(s);
      } else {
        sideBOpen.push(s);
      }
    }
    if (sideATaken <= sideBTaken && sideAOpen.length > 0) return sideAOpen;
    if (sideBOpen.length > 0) return sideBOpen;
    return sideAOpen.length > 0 ? sideAOpen : [1];
  }, [roomSeats, maximumSlots]);
  const firstOpenSeat = computeSideSeatPool[0] ?? 1;
  const pickAutoBalancedSeat = () =>
    computeSideSeatPool[Math.floor(Math.random() * computeSideSeatPool.length)] ?? firstOpenSeat;
  const [selectedSeat, setSelectedSeat] = useState<number>(firstOpenSeat);
  const [lockedSeatResult, setLockedSeatResult] = useState<number | null>(null);
  const [switchingToSeat, setSwitchingToSeat] = useState<number | null>(null);
  const isBrTeamSlot = (gameMode === 'br_rank' || gameMode === 'battle_royale') && teamSize > 1;
  const requiresTeamRoster = Boolean(isTeamVsTeam || isBrTeamSlot);
  const [joinedIdentity, setJoinedIdentity] = useState<{
    uid: string;
    ign: string;
    level: number | null;
  } | null>(null);
  const boundUid = ((defaultUid ?? '').trim() || joinedIdentity?.uid || '').replace(/\D/g, '').slice(0, 15);
  const boundIgn = (defaultIgn ?? '').trim() || joinedIdentity?.ign || '';
  const boundLevel =
    typeof defaultFfLevel === 'number' ? defaultFfLevel : (joinedIdentity?.level ?? null);
  const hasPermanentUid = Boolean(boundUid && boundIgn);

  const [freefireIgn, setFreefireIgn] = useState(defaultIgn ?? '');
  const [freefireUid, setFreefireUid] = useState(() => (defaultUid ?? '').replace(/\D/g, '').slice(0, 15));
  const [ffRegion, setFfRegion] = useState('IND');
  const [checkingUid, setCheckingUid] = useState(false);
  const [apiLookupFallback, setApiLookupFallback] = useState(false);
  const [failedUidChecks, setFailedUidChecks] = useState<Record<string, string>>({});
  const [cachedFailedUidMsg, setCachedFailedUidMsg] = useState<string | null>(null);
  const [uidVerification, setUidVerification] = useState<{
    uid: string;
    region: string;
    token: string;
  } | null>(null);
  const [verifiedLevel, setVerifiedLevel] = useState<number | null>(
    typeof defaultFfLevel === 'number' ? defaultFfLevel : null
  );
  const [teamName, setTeamName] = useState('');
  const [teammates, setTeammates] = useState<Array<{ ign: string; uid: string }>>(() =>
    requiresTeamRoster ? Array.from({ length: Math.max(0, teamSize - 1) }, () => ({ ign: '', uid: '' })) : []
  );

  const resolvedTeammates = useMemo(() => {
    const needed = requiresTeamRoster ? Math.max(0, teamSize - 1) : 0;
    if (teammates.length === needed) return teammates;
    return Array.from({ length: needed }, (_, idx) => teammates[idx] ?? { ign: '', uid: '' });
  }, [requiresTeamRoster, teamSize, teammates]);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [payMethodOverride, setPayMethod] = useState<'AR' | 'A' | null>(null);
  const [fetchedBalances, setFetchedBalances] = useState<{ a: number; ar: number } | null>(null);

  const aBalance = fetchedBalances?.a ?? (typeof defaultABalance === 'number' ? defaultABalance : 0);
  const arBalance = fetchedBalances?.ar ?? (typeof defaultArBalance === 'number' ? defaultArBalance : 0);
  const payMethod: 'AR' | 'A' =
    payMethodOverride ?? (entryFee > 0 && arBalance >= entryFee ? 'AR' : 'A');

  useEffect(() => {
    const onSeatPickEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ tournamentId?: string; seatNumber?: number }>).detail;
      if (!detail || detail.tournamentId !== tournamentId) return;
      if (typeof detail.seatNumber === 'number' && detail.seatNumber >= 1 && detail.seatNumber <= maximumSlots) {
        setSelectedSeat(detail.seatNumber);
      } else {
        setSelectedSeat(firstOpenSeat);
      }
      setSubmitted(false);
      setOpen(true);
    };
    window.addEventListener('arenax:open-enroll-seat', onSeatPickEvent);
    return () => window.removeEventListener('arenax:open-enroll-seat', onSeatPickEvent);
  }, [tournamentId, maximumSlots, firstOpenSeat]);

  useEffect(() => {
    if (!open || !isSignedIn) return;
    fetch('/api/v1/referrals?summary=1')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setFetchedBalances({
            a: d.aBalance ?? 0,
            ar: d.arBalance ?? 0,
          });
        }
      })
      .catch(() => {});
  }, [open, isSignedIn]);

  const effectiveUid = hasPermanentUid
    ? boundUid
    : freefireUid.replace(/\D/g, '').slice(0, 15);
  const effectiveIgn = hasPermanentUid ? boundIgn : freefireIgn.trim();
  const effectiveLevel = hasPermanentUid ? boundLevel : verifiedLevel;
  const cleanUid = effectiveUid;
  const ignValid = hasPermanentUid || effectiveIgn.length >= 2 || /^[0-9]{8,15}$/.test(cleanUid);
  const uidValid = /^[0-9]{8,15}$/.test(cleanUid);
  const teamNameValid = !isTeamVsTeam || teamName.trim().length >= 2;
  const teammatesValid =
    !requiresTeamRoster ||
    resolvedTeammates.every((p) => p.ign.trim().length >= 2 && /^[0-9]{8,15}$/.test(p.uid.replace(/\D/g, '')));
  const tokenBalanceOk =
    entryFee <= 0 || (payMethod === 'AR' ? arBalance >= entryFee : aBalance >= entryFee);
  const seatValid = Boolean(selectedSeat && selectedSeat >= 1 && selectedSeat <= maximumSlots);
  const canSubmit = !myLockedSeat && seatValid && ignValid && uidValid && teamNameValid && teammatesValid && tokenBalanceOk;

  const lookupUidOnce = async (
    targetUid: string
  ): Promise<{ ign: string; level: number | null; verificationToken?: string } | null> => {
    const cacheKey = `${ffRegion}:${targetUid}`;
    const cachedFailed = failedUidChecks[cacheKey];
    if (cachedFailed) {
      setCachedFailedUidMsg(cachedFailed);
      toast.error(cachedFailed);
      return null;
    }
    setCheckingUid(true);
    try {
      const res = await fetch(
        `/api/v1/freefire/player?uid=${encodeURIComponent(targetUid)}&region=${encodeURIComponent(ffRegion)}`,
        { cache: 'no-store' }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) {
        if (data?.code === 'UID_ALREADY_LOCKED' && data.lockedUid) {
          const boundUid = String(data.lockedUid).replace(/\D/g, '').slice(0, 15);
          const boundNick = typeof data.lockedNickname === 'string' ? data.lockedNickname.trim() : '';
          const boundLvl = typeof data.lockedLevel === 'number' ? data.lockedLevel : null;
          setJoinedIdentity({
            uid: boundUid,
            ign: boundNick || freefireIgn.trim() || 'Player',
            level: boundLvl,
          });
          setFreefireUid(boundUid);
          if (boundNick) setFreefireIgn(boundNick);
          if (boundLvl !== null) setVerifiedLevel(boundLvl);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('arenax:session-changed'));
          }
          router.refresh();
        } else {
          const errMsg = data?.error || 'Could not verify Free Fire UID';
          setFailedUidChecks((prev) => ({ ...prev, [cacheKey]: errMsg }));
          setCachedFailedUidMsg(errMsg);
        }
        toast.error(data?.error || 'Could not verify Free Fire UID');
        return null;
      }
      if (typeof data.level === 'number' && data.level >= 1) {
        setVerifiedLevel(data.level);
      }
      const nextToken = typeof data.verificationToken === 'string' ? data.verificationToken : undefined;
      if (nextToken) {
        setUidVerification({ uid: targetUid, region: ffRegion, token: nextToken });
      }
      if (data.found && data.nickname) {
        const verifiedUid = String(data.uid || targetUid).replace(/\D/g, '').slice(0, 15);
        const verifiedIgn = String(data.nickname).trim();
        const verifiedLvl = typeof data.level === 'number' ? data.level : null;
        setCachedFailedUidMsg(null);
        setFreefireUid(verifiedUid);
        setFreefireIgn(verifiedIgn);
        if (data.uidLocked) {
          setJoinedIdentity({
            uid: verifiedUid,
            ign: verifiedIgn,
            level: verifiedLvl,
          });
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new Event('arenax:session-changed'));
          }
          toast.success(
            `Verified & Locked ${verifiedIgn}${verifiedLvl ? ` (Lv.${verifiedLvl})` : ''}`
          );
          router.refresh();
        } else {
          toast.success(`Verified ${verifiedIgn}${verifiedLvl ? ` (Lv.${verifiedLvl})` : ''}`);
        }
        return {
          ign: verifiedIgn,
          level: verifiedLvl,
          verificationToken: nextToken,
        };
      }
      if (!data.apiConfigured || /quota|limit|timed out|unavailable/i.test(String(data.message ?? ''))) {
        setApiLookupFallback(true);
        toast.info(data.message || 'Check UID again or enter your Free Fire Name.');
      } else {
        const notFoundMsg = data.message || 'Free Fire UID was not found.';
        setFailedUidChecks((prev) => ({ ...prev, [cacheKey]: notFoundMsg }));
        setCachedFailedUidMsg(notFoundMsg);
        toast.error(notFoundMsg);
      }
      return null;
    } finally {
      setCheckingUid(false);
    }
  };

  const executeEnrollRequest = async (): Promise<boolean> => {
    if (myLockedSeat) {
      toast.error(`Seat #${myLockedSeat.seat_number ?? 1} is already joined for your account. Tap any open seat to switch.`);
      return false;
    }
    if (!seatValid) {
      toast.error('Please select an open seat in the match room.');
      return false;
    }
    if (!uidValid) {
      toast.error('Enter a valid 8–15 digit Free Fire UID.');
      return false;
    }
    let resolvedSubmitIgn = effectiveIgn;
    let activeVerificationToken =
      uidVerification && uidVerification.uid === cleanUid && uidVerification.region === ffRegion
        ? uidVerification.token
        : undefined;
    if (!hasPermanentUid && resolvedSubmitIgn.length < 2) {
      const fetched = await lookupUidOnce(cleanUid);
      if (fetched?.ign && fetched.ign.trim().length >= 2) {
        resolvedSubmitIgn = fetched.ign.trim();
        if (fetched.verificationToken) {
          activeVerificationToken = fetched.verificationToken;
        }
      } else {
        if (!failedUidChecks[`${ffRegion}:${cleanUid}`]) {
          toast.error('Enter your Free Fire Name (IGN) or verify UID first.');
        }
        return false;
      }
    }
    if (!teamNameValid) {
      toast.error('Enter your Team Name to lock the full Team vs Team slot.');
      return false;
    }
    if (!teammatesValid) {
      toast.error(`Enter valid IGN & 8–15 digit UID for all ${Math.max(0, teamSize - 1)} teammates.`);
      return false;
    }
    if (!tokenBalanceOk) {
      toast.error(`Insufficient ${payMethod} Tokens in Wallet. Add Money in Wallet first.`);
      return false;
    }

    setBusy(true);
    try {
      const rosterPlayers = requiresTeamRoster
        ? [
            { ign: resolvedSubmitIgn, uid: cleanUid },
            ...resolvedTeammates.map((p) => ({ ign: p.ign.trim(), uid: p.uid.replace(/\D/g, '').slice(0, 15) })),
          ]
        : undefined;

      const res = await fetch('/api/v1/registrations/quick-entry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId,
          freefireIgn: resolvedSubmitIgn,
          freefireUid: cleanUid,
          freefireRegion: ffRegion,
          freefireVerificationToken: activeVerificationToken,
          teamName: teamName.trim() || undefined,
          rosterPlayers,
          seatNumber: selectedSeat,
          paymentReference: entryFee > 0 ? `${payMethod}-TOKENS` : 'FREE-ENTRY',
          tokenCurrency: entryFee > 0 ? payMethod : null,
          idempotencyKey:
            typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `join-${tournamentId}-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not confirm match entry.');
        if (data.code === 'MFA_AAL2_REQUIRED') {
          window.location.href = `/${locale}/mfa?mode=verify&next=/${locale}/tournaments/${tournamentSlug}`;
        }
        return false;
      }
      if (data?.profileIdentity?.freefireUid || data?.profileIdentity?.gameNickname) {
        const nextUid = String(data.profileIdentity.freefireUid || cleanUid);
        const nextIgn = String(data.profileIdentity.gameNickname || resolvedSubmitIgn);
        const nextLvl =
          typeof data.profileIdentity.ffLevel === 'number' ? data.profileIdentity.ffLevel : verifiedLevel;
        setJoinedIdentity({ uid: nextUid, ign: nextIgn, level: nextLvl });
        setFreefireUid(nextUid);
        setFreefireIgn(nextIgn);
        if (typeof nextLvl === 'number') {
          setVerifiedLevel(nextLvl);
        }
      }
      const seatBooked = data?.registration?.seat_number ?? selectedSeat;
      setLockedSeatResult(seatBooked);
      setSubmitted(true);
      toast.success(
        data?.roomReleasedImmediately && data?.roomId
          ? `Joined Seat #${seatBooked}! Room ID: ${data.roomId} • Pass: ${data.roomPassword}`
          : entryFee > 0
            ? `Confirmed! Paid ${entryFee} ${payMethod} Tokens from Wallet • Seat #${seatBooked}`
            : `Confirmed! Joined Seat #${seatBooked}`
      );
      router.refresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('arenax:session-changed'));
        window.dispatchEvent(new CustomEvent('arenax:tournament-joined', { detail: { tournamentId } }));
      }
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchInModal = async (targetSeat: number) => {
    setSwitchingToSeat(targetSeat);
    try {
      const res = await fetch('/api/v1/registrations/switch-seat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tournamentId, seatNumber: targetSeat }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not switch seat.');
        return;
      }
      setLockedSeatResult(targetSeat);
      toast.success(`Switched to Seat #${targetSeat}!`);
      router.refresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('arenax:session-changed'));
        window.dispatchEvent(new CustomEvent('arenax:tournament-joined', { detail: { tournamentId } }));
      }
    } finally {
      setSwitchingToSeat(null);
    }
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeEnrollRequest();
  };

  if (!isSignedIn) {
    return (
      <Link
        href={`/login?next=/${locale}/tournaments/${tournamentSlug}`}
        className="ax-ff-btn-gold inline-flex items-center gap-2.5 px-6 py-3.5 text-sm uppercase"
      >
        <img
          src={ARENAX_CHARACTERS.queen}
          alt=""
          className="h-6 w-6 rounded-md border border-slate-950/30 object-cover"
        />
        <span>
          {entryFee > 0 ? `Sign In & Join (${entryFee} Tokens)` : 'Sign In & Join Free'}
        </span>
        <ArrowRight className="h-4 w-4" />
      </Link>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSubmitted(false);
          setSelectedSeat(pickAutoBalancedSeat());
          setOpen(true);
        }}
        className={`inline-flex cursor-pointer items-center gap-2.5 px-6 py-3.5 text-sm uppercase ${
          myLockedSeat
            ? 'rounded-xl border border-emerald-400/60 bg-emerald-500/15 font-display font-bold text-emerald-200'
            : 'ax-ff-btn-gold'
        }`}
      >
        <img
          src={ARENAX_CHARACTERS.queen}
          alt=""
          className="h-6 w-6 rounded-md border border-slate-950/30 object-cover"
        />
        {myLockedSeat ? <CheckCircle2 className="h-4 w-4 text-emerald-300" /> : <Gamepad2 className="h-4 w-4" />}
        <span>
          {myLockedSeat
            ? `Seat #${myLockedSeat.seat_number ?? 1} Joined • Choose / Switch Seat`
            : isTeamVsTeam
              ? entryFee > 0
                ? `Join Match (${entryFee} Tokens)`
                : 'Join Match Free'
              : entryFee > 0
                ? `Join Match (${entryFee} Tokens)`
                : 'Join Match Free'}
        </span>
        <ArrowRight className="h-4 w-4" />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm transition-opacity duration-150"
        >
          <div
            className="ax-ff-frame ax-ff-ember-glow max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-5 text-white sm:p-6"
          >
              <div className="mb-5 flex items-start justify-between gap-4 border-b border-amber-500/20 pb-4">
                <div>
                  <Badge variant="warning" className="mb-2">
                    {isTeamVsTeam
                      ? `TEAM VS TEAM (${teamSize}v${teamSize})`
                      : isBrTeamSlot
                        ? `BR TEAM (${teamSize}P SLOT • 1 PAYS)`
                        : mode.toUpperCase()}{' '}
                    • {entryFee > 0 ? `${entryFee} TOKENS ENTRY` : 'FREE ENTRY'} •{' '}
                    {winningPrizeTokens} A PRIZE POOL
                    {perKillTokens > 0 ? ` • ${perKillTokens} A / KILL` : ''}
                  </Badge>
                  <h2 className="ax-booyah-text font-display text-2xl font-black uppercase sm:text-3xl">
                    {tournamentTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close join window"
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:border-amber-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {submitted ? (
                <div className="space-y-5 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/50 bg-emerald-500/10 p-4">
                    <div className="flex items-center gap-3">
                      <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-300" />
                      <div>
                        <p className="font-display text-lg font-bold text-white">
                          Joined &amp; {entryFee > 0 ? `${entryFee} ${payMethod} Paid` : 'Confirmed'} • Seat #{lockedSeatResult ?? selectedSeat}
                        </p>
                        <p className="font-mono text-xs text-cyan-300">
                          {effectiveIgn || freefireIgn.trim()}
                          {effectiveLevel ? ` • Lv.${effectiveLevel}` : ''} • UID: {cleanUid}
                        </p>
                      </div>
                    </div>
                    <Badge variant="success" className="gap-1">
                      <ArrowLeftRight className="h-3 w-3" /> Tap open seat to switch
                    </Badge>
                  </div>

                  <MatchRoomSeatGrid
                    maximumSlots={maximumSlots}
                    roomSeats={
                      roomSeats.some((s) => s.captain_id === userId)
                        ? roomSeats.map((s) =>
                            s.captain_id === userId
                              ? { ...s, seat_number: lockedSeatResult ?? s.seat_number }
                              : s
                          )
                        : [
                            ...roomSeats,
                            {
                              seat_number: lockedSeatResult ?? selectedSeat,
                              captain_id: userId ?? 'me',
                              player_ign: effectiveIgn || freefireIgn.trim(),
                              player_uid: cleanUid,
                              player_level: effectiveLevel,
                              team_name: teamName.trim() || effectiveIgn || freefireIgn.trim(),
                              team_side: ((lockedSeatResult ?? selectedSeat) % 2 === 1 ? 'ally' : 'enemy'),
                            } as RoomSeatEntry,
                          ]
                    }
                    isTeamVsTeam={isTeamVsTeam}
                    currentUserId={userId}
                    compact
                    switchingToSeat={switchingToSeat}
                    onSwitchSeatTrigger={handleSwitchInModal}
                  />

                  <div className="flex flex-wrap justify-between gap-3 pt-1">
                    <Button asChild>
                      <Link href="/dashboard/tickets" onClick={() => setOpen(false)}>
                        Open Match Tickets
                      </Link>
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                      Done
                    </Button>
                  </div>
                </div>
              ) : myLockedSeat ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-4">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-400/60 bg-emerald-500/20 font-display text-sm font-black text-emerald-200">
                        {(myLockedSeat.player_ign || 'P').charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className="font-display text-base font-bold text-white">
                          {myLockedSeat.player_ign}{' '}
                          {myLockedSeat.username ? (
                            <span className="font-mono text-xs text-slate-300">@{myLockedSeat.username}</span>
                          ) : null}
                        </p>
                        <p className="font-mono text-xs text-cyan-300">
                          FF UID: {myLockedSeat.player_uid}
                          {typeof myLockedSeat.player_level === 'number' && myLockedSeat.player_level > 0
                            ? ` • Lv.${myLockedSeat.player_level}`
                            : ''} &bull; Seat #{myLockedSeat.seat_number ?? 1}
                        </p>
                      </div>
                    </div>
                    <Badge variant="success" className="gap-1">
                      <ArrowLeftRight className="h-3 w-3" /> Tap seat to switch
                    </Badge>
                  </div>

                  <MatchRoomSeatGrid
                    maximumSlots={maximumSlots}
                    roomSeats={roomSeats}
                    isTeamVsTeam={isTeamVsTeam}
                    currentUserId={userId}
                    compact
                    switchingToSeat={switchingToSeat}
                    onSwitchSeatTrigger={handleSwitchInModal}
                  />

                  <div className="flex justify-end">
                    <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                      Close
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleConfirmSubmit} className="grid gap-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-300">
                        <Lock className="h-3.5 w-3.5" />
                        1. Choose Seat
                      </span>
                      <Badge variant="warning" className="font-mono text-[10px]">
                        SELECTED: SEAT #{selectedSeat}
                      </Badge>
                    </div>
                    <MatchRoomSeatGrid
                      maximumSlots={maximumSlots}
                      roomSeats={roomSeats}
                      isTeamVsTeam={isTeamVsTeam}
                      currentUserId={userId}
                      interactive
                      selectedSeat={selectedSeat}
                      onSelectSeat={setSelectedSeat}
                      roomInfo={{
                        title: tournamentTitle,
                        map: mapName,
                        bannerUrl,
                        mode,
                        gameMode,
                        entryFee,
                        winningPrizeTokens,
                        killPoints,
                      }}
                    />
                  </div>

                  <div className="space-y-4 lg:col-span-5">
                    {hasPermanentUid ? (
                      <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/75 px-3.5 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Gamepad2 className="h-4 w-4 shrink-0 text-amber-400" />
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-white">
                              <span className="truncate">{boundIgn}</span>
                              {boundLevel ? (
                                <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-amber-300">
                                  Lv.{boundLevel}
                                </span>
                              ) : null}
                              <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                <Lock className="h-2.5 w-2.5" /> Fixed
                              </span>
                            </p>
                            <p className="font-mono text-xs text-cyan-300">UID: {boundUid}</p>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-amber-300">
                          Seat #{selectedSeat}
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-3 rounded-xl border border-white/10 bg-slate-950/75 p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
                            <Gamepad2 className="h-4 w-4" />
                            <span>Free Fire UID</span>
                          </span>
                          {verifiedLevel !== null && (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                              Lv.{verifiedLevel}
                            </span>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor="quick-ff-uid">Free Fire UID *</Label>
                          <div className="flex gap-1.5">
                            <Input
                              id="quick-ff-uid"
                              inputMode="numeric"
                              maxLength={15}
                              value={cleanUid}
                              onChange={(e) => {
                                const nextUid = e.target.value.replace(/\D/g, '').slice(0, 15);
                                setFreefireUid(nextUid);
                                setCachedFailedUidMsg(null);
                                setUidVerification(null);
                                if (!hasPermanentUid && !apiLookupFallback) {
                                  setFreefireIgn('');
                                  setVerifiedLevel(null);
                                }
                              }}
                              required
                              placeholder="Enter 8–15 digit UID"
                              className="flex-1 font-mono tracking-wider"
                            />
                            <select
                              aria-label="Free Fire Region"
                              value={ffRegion}
                              onChange={(e) => {
                                setFfRegion(e.target.value);
                                setCachedFailedUidMsg(null);
                                setUidVerification(null);
                              }}
                              className="h-10 rounded-lg border border-slate-700 bg-slate-900 px-2 font-mono text-xs text-slate-200"
                            >
                              <option value="IND">IND</option>
                              <option value="BD">BD</option>
                              <option value="SG">SG</option>
                              <option value="BR">BR</option>
                              <option value="ID">ID</option>
                            </select>
                            <button
                              type="button"
                              disabled={!uidValid || checkingUid}
                              onClick={() => void lookupUidOnce(cleanUid)}
                              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50"
                            >
                              <SearchCheck className="h-3.5 w-3.5" />
                              {checkingUid ? '...' : 'Verify'}
                            </button>
                          </div>
                          {cleanUid.length > 0 && !uidValid && (
                            <p className="text-[11px] text-amber-300">
                              Enter 8–15 digits ({Math.max(0, 8 - cleanUid.length)} more minimum)
                            </p>
                          )}
                          {cachedFailedUidMsg && uidValid && (
                            <p className="text-[11px] text-rose-300">{cachedFailedUidMsg}</p>
                          )}
                        </div>

                        {(Boolean(freefireIgn.trim()) ||
                          Boolean(uidVerification && uidVerification.uid === cleanUid) ||
                          apiLookupFallback) && (
                          <div className="space-y-1.5">
                            <Label htmlFor="quick-ff-ign" className="flex items-center justify-between">
                              <span>Free Fire Username (IGN)</span>
                              {verifiedLevel !== null && (
                                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                                  Lv.{verifiedLevel}
                                </span>
                              )}
                            </Label>
                            <Input
                              id="quick-ff-ign"
                              value={freefireIgn}
                              readOnly={!apiLookupFallback}
                              onChange={(e) => setFreefireIgn(e.target.value)}
                              placeholder="Verified in-game name"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {(mode !== 'solo' || requiresTeamRoster) && (
                      <div className="space-y-1.5">
                        <Label htmlFor="quick-team-name">
                          <Users className="mr-1 inline h-3.5 w-3.5 text-amber-400" />
                          {isTeamVsTeam ? 'Team Name *' : `${teamSize}P Squad / Duo Name (Optional)`}
                        </Label>
                        <Input
                          id="quick-team-name"
                          value={teamName}
                          onChange={(e) => setTeamName(e.target.value)}
                          required={isTeamVsTeam}
                          placeholder="e.g. Booyah Kings"
                        />
                      </div>
                    )}

                    {requiresTeamRoster && resolvedTeammates.length > 0 && (
                      <div className="space-y-2 rounded-xl border border-amber-400/30 bg-slate-950/75 p-3">
                        <p className="text-xs font-bold text-amber-300">
                          Roster ({resolvedTeammates.length + 1} Players • 1 Pays)
                        </p>
                        <div className="space-y-2">
                          {resolvedTeammates.map((player, idx) => {
                            const updateTeammate = (field: 'ign' | 'uid', val: string) =>
                              setTeammates((prev) => {
                                const needed = requiresTeamRoster ? Math.max(0, teamSize - 1) : 0;
                                const base = Array.from({ length: needed }, (_, i) => prev[i] ?? { ign: '', uid: '' });
                                return base.map((item, i) => (i === idx ? { ...item, [field]: val } : item));
                              });
                            return (
                              <div key={idx} className="grid gap-2 sm:grid-cols-2">
                                <Input
                                  aria-label={`Teammate ${idx + 2} IGN`}
                                  value={player.ign}
                                  onChange={(e) => updateTeammate('ign', e.target.value)}
                                  required
                                  placeholder={`Player ${idx + 2} FF Name *`}
                                />
                                <Input
                                  aria-label={`Teammate ${idx + 2} UID`}
                                  inputMode="numeric"
                                  maxLength={15}
                                  value={player.uid}
                                  onChange={(e) =>
                                    updateTeammate('uid', e.target.value.replace(/\D/g, '').slice(0, 15))
                                  }
                                  required
                                  placeholder="8–15 digit UID *"
                                  className="font-mono"
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {entryFee > 0 && (
                      <div className="space-y-3 rounded-xl border border-white/10 bg-slate-950/75 p-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="flex items-center gap-1.5 font-bold text-amber-300">
                            <Coins className="h-3.5 w-3.5" /> Wallet Entry Fee
                          </span>
                          <span className="font-mono font-bold text-white">{entryFee} Tokens</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <button
                            type="button"
                            disabled={arBalance < entryFee}
                            onClick={() => setPayMethod('AR')}
                            className={`cursor-pointer rounded-lg border px-2 py-2 font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                              payMethod === 'AR'
                                ? 'border-cyan-400 bg-cyan-400/20 text-cyan-200'
                                : 'border-slate-700 bg-slate-950/70 text-slate-300'
                            }`}
                          >
                            AR Tokens ({arBalance})
                          </button>
                          <button
                            type="button"
                            disabled={aBalance < entryFee}
                            onClick={() => setPayMethod('A')}
                            className={`cursor-pointer rounded-lg border px-2 py-2 font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                              payMethod === 'A'
                                ? 'border-emerald-400 bg-emerald-400/20 text-emerald-200'
                                : 'border-slate-700 bg-slate-950/70 text-slate-300'
                            }`}
                          >
                            A Tokens ({aBalance})
                          </button>
                        </div>

                        {tokenBalanceOk ? (
                          <div className="flex items-center gap-2 rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" />
                            <span>
                              Deducts <strong>{entryFee} {payMethod} Tokens</strong> from your Wallet.
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-2 rounded-lg border border-amber-400/40 bg-amber-500/10 p-3 text-xs text-amber-100">
                            <p>
                              Need <strong>{entryFee} Tokens</strong> ({aBalance} A, {arBalance} AR). Top up in Wallet.
                            </p>
                            <Button type="button" size="sm" className="w-full gap-1.5" asChild>
                              <Link href="/dashboard/wallet?tab=buy" onClick={() => setOpen(false)}>
                                <Wallet className="h-3.5 w-3.5" />
                                <span>Add Money in Wallet</span>
                              </Link>
                            </Button>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-2.5 pt-1">
                      <Button
                        type="submit"
                        size="lg"
                        disabled={!canSubmit || busy}
                        className="ax-ff-btn-gold h-11 w-full gap-2 border-0 text-sm uppercase"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>
                          {busy
                            ? 'Confirming...'
                            : entryFee > 0
                              ? `Confirm & Pay ${entryFee} ${payMethod} • Seat #${selectedSeat}`
                              : `Confirm & Join Seat #${selectedSeat}`}
                        </span>
                      </Button>
                      {!canSubmit && (
                        <p className="text-center text-[11px] text-amber-300">
                          {!seatValid
                            ? 'Select an open seat first'
                            : !ignValid || !uidValid
                              ? apiLookupFallback
                                ? 'Enter Free Fire Name & 8–15 digit UID'
                                : 'Enter valid 8–15 digit Free Fire UID'
                              : !teamNameValid || !teammatesValid
                                ? 'Complete Team details & 8–15 digit teammate UIDs'
                                : `Need ${entryFee} A or AR Tokens in Wallet`}
                        </p>
                      )}
                      <div className="flex justify-end">
                        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  </div>
                </form>
              )}
          </div>
        </div>
      )}
    </>
  );
}
