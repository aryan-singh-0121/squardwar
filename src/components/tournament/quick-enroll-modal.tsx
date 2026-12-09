'use client';

import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CheckCircle2,
  Clock,
  Coins,
  Gamepad2,
  Lock,
  QrCode,
  ShieldCheck,
  Upload,
  X,
  ArrowRight,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Link, useRouter } from '@/i18n/navigation';
import { uploadSecureImage } from '@/lib/utilities/upload-client';
import { ARENAX_CHARACTERS } from '@/lib/utilities/posters';
import type { RoomSeatEntry } from '@/features/tournaments/service';
import { MatchRoomSeatGrid } from '@/components/tournament/match-room-seat-grid';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { UpiPaymentQrCard } from '@/components/ui/upi-payment-qr-card';
import { SlideToConfirmButton } from '@/components/ui/slide-to-confirm';
import { isDirectQrMatchEntryAllowed } from '@/lib/utilities/payment-policy';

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
  roomSeats = [],
  entryFee,
  winningPrizeTokens,
  paymentQrUrl,
  isSignedIn,
  locale,
  defaultIgn,
  defaultUid,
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
  roomSeats?: RoomSeatEntry[];
  entryFee: number;
  winningPrizeTokens: number;
  paymentQrUrl: string | null;
  isSignedIn: boolean;
  locale: string;
  defaultIgn?: string;
  defaultUid?: string;
  userId?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const myLockedSeat = useMemo(
    () => (userId ? roomSeats.find((s) => s.captain_id === userId) ?? null : null),
    [roomSeats, userId]
  );
  const firstOpenSeat = useMemo(() => {
    const taken = new Set(roomSeats.map((s) => s.seat_number).filter((n): n is number => Boolean(n)));
    for (let s = 1; s <= Math.max(1, maximumSlots); s += 1) {
      if (!taken.has(s)) return s;
    }
    return 1;
  }, [roomSeats, maximumSlots]);
  const [selectedSeat, setSelectedSeat] = useState<number>(firstOpenSeat);
  const [lockedSeatResult, setLockedSeatResult] = useState<number | null>(null);
  const [freefireIgn, setFreefireIgn] = useState(defaultIgn ?? '');
  const [freefireUid, setFreefireUid] = useState(defaultUid ?? '');
  const [teamName, setTeamName] = useState('');
  const [teammates, setTeammates] = useState<Array<{ ign: string; uid: string }>>(() =>
    isTeamVsTeam ? Array.from({ length: Math.max(0, teamSize - 1) }, () => ({ ign: '', uid: '' })) : []
  );
  const [paymentRef, setPaymentRef] = useState('');
  const [paymentProofPath, setPaymentProofPath] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const directQrAllowed = isDirectQrMatchEntryAllowed();
  const [payMethod, setPayMethod] = useState<'qr' | 'AR' | 'A'>(directQrAllowed ? 'qr' : 'A');
  const [aBalance, setABalance] = useState(0);
  const [arBalance, setArBalance] = useState(0);

  useEffect(() => {
    const onSeatPickEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ tournamentId?: string; seatNumber?: number }>).detail;
      if (!detail || detail.tournamentId !== tournamentId) return;
      if (typeof detail.seatNumber === 'number' && detail.seatNumber >= 1 && detail.seatNumber <= maximumSlots) {
        setSelectedSeat(detail.seatNumber);
      }
      setSubmitted(false);
      setOpen(true);
    };
    window.addEventListener('arenax:open-enroll-seat', onSeatPickEvent);
    return () => window.removeEventListener('arenax:open-enroll-seat', onSeatPickEvent);
  }, [tournamentId, maximumSlots]);

  useEffect(() => {
    if (!open || !isSignedIn) return;
    fetch('/api/v1/referrals')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          const nextA = d.aBalance ?? 0;
          const nextAr = d.arBalance ?? 0;
          setABalance(nextA);
          setArBalance(nextAr);
          if (!directQrAllowed && entryFee > 0) {
            setPayMethod(nextAr >= entryFee ? 'AR' : 'A');
          }
        }
      })
      .catch(() => {});
  }, [open, isSignedIn, directQrAllowed, entryFee]);

  const cleanUtr = paymentRef.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const ignValid = freefireIgn.trim().length >= 2;
  const uidValid = /^[0-9]{6,15}$/.test(freefireUid.trim());
  const teamNameValid = !isTeamVsTeam || teamName.trim().length >= 2;
  const teammatesValid =
    !isTeamVsTeam ||
    teammates.every((p) => p.ign.trim().length >= 2 && /^[0-9]{6,15}$/.test(p.uid.trim()));
  const utrValid = entryFee <= 0 || payMethod !== 'qr' || (directQrAllowed && cleanUtr.length >= 8);
  const tokenBalanceOk =
    entryFee <= 0 ||
    payMethod === 'qr' ||
    (payMethod === 'AR' ? arBalance >= entryFee : aBalance >= entryFee);
  const seatValid = Boolean(selectedSeat && selectedSeat >= 1 && selectedSeat <= maximumSlots);
  const canSubmit = !myLockedSeat && seatValid && ignValid && uidValid && teamNameValid && teammatesValid && utrValid && tokenBalanceOk;

  const executeEnrollRequest = async (): Promise<boolean> => {
    if (myLockedSeat) {
      toast.error(`Seat #${myLockedSeat.seat_number ?? 1} is already fixed for your account.`);
      return false;
    }
    if (!seatValid) {
      toast.error('Please select an available seat in the match room.');
      return false;
    }
    if (!ignValid) {
      toast.error('Enter your exact Free Fire In-Game Name (IGN).');
      return false;
    }
    if (!uidValid) {
      toast.error('Enter your valid 6 to 15 digit Free Fire UID / ID Code.');
      return false;
    }
    if (!teamNameValid) {
      toast.error('Enter your Team Name to lock the full Team vs Team slot.');
      return false;
    }
    if (!teammatesValid) {
      toast.error(`Enter valid IGN & 6-15 digit UID for all ${Math.max(0, teamSize - 1)} teammates.`);
      return false;
    }
    if (entryFee > 0 && payMethod === 'qr' && cleanUtr.length < 8) {
      toast.error('Enter a valid 8+ digit UPI UTR number after scanning the QR.');
      return false;
    }

    setBusy(true);
    try {
      const rosterPlayers = isTeamVsTeam
        ? [
            { ign: freefireIgn.trim(), uid: freefireUid.trim() },
            ...teammates.map((p) => ({ ign: p.ign.trim(), uid: p.uid.trim() })),
          ]
        : undefined;

      const res = await fetch('/api/v1/registrations/quick-entry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tournamentId,
          freefireIgn: freefireIgn.trim(),
          freefireUid: freefireUid.trim(),
          teamName: teamName.trim() || undefined,
          rosterPlayers,
          seatNumber: selectedSeat,
          paymentReference: payMethod === 'qr' ? cleanUtr : `${payMethod}-TOKENS`,
          paymentProofPath: payMethod === 'qr' ? paymentProofPath || undefined : undefined,
          tokenCurrency: entryFee > 0 && payMethod !== 'qr' ? payMethod : null,
          idempotencyKey:
            typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `join-${tournamentId}-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not submit entry request.');
        if (data.code === 'MFA_AAL2_REQUIRED') {
          window.location.href = `/${locale}/mfa?mode=verify&next=/${locale}/tournaments/${tournamentSlug}`;
        }
        return false;
      }
      setLockedSeatResult(data?.registration?.seat_number ?? selectedSeat);
      setSubmitted(true);
      toast.success(
        entryFee > 0 && payMethod !== 'qr'
          ? `Paid ${entryFee} ${payMethod} Tokens & locked Seat #${data?.registration?.seat_number ?? selectedSeat}!`
          : `Seat #${data?.registration?.seat_number ?? selectedSeat} locked & submitted!`
      );
      router.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeEnrollRequest();
  };

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userId) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Screenshot must be under 5 MB.');
      return;
    }
    const { data, error } = await uploadSecureImage({ bucket: 'payment-proofs', file });
    if (error || !data) {
      toast.error(error || 'Upload failed');
      return;
    }
    setPaymentProofPath(data.path);
    toast.success('Payment screenshot verified & attached securely.');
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
          {isTeamVsTeam
            ? entryFee > 0
              ? `Sign In • Book Team Slot (${entryFee} Tokens)`
              : 'Sign In • Book Full Team Slot'
            : entryFee > 0
              ? directQrAllowed
                ? `Sign In to Pay ₹${entryFee} & Enter`
                : `Sign In to Join (${entryFee} Tokens)`
              : 'Sign In to Register'}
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
          setSelectedSeat(firstOpenSeat);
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
        {myLockedSeat ? <Lock className="h-4 w-4 text-emerald-300" /> : <QrCode className="h-4 w-4" />}
        <span>
          {myLockedSeat
            ? `Seat #${myLockedSeat.seat_number ?? 1} Locked (${myLockedSeat.player_ign} • ${myLockedSeat.player_uid})`
            : isTeamVsTeam
              ? entryFee > 0
                ? `Pick Seat & Book Team (${entryFee} Tokens • 1-Pay)`
                : 'Pick Seat & Book Full Team Slot'
              : entryFee > 0
                ? directQrAllowed
                  ? `Pay ₹${entryFee} QR & Enter Match`
                  : `Pick Seat & Slide to Pay (${entryFee} Tokens)`
                : 'Pick Seat & Verify Free Fire ID'}
        </span>
        <ArrowRight className="h-4 w-4" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0, y: 18 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 12 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="ax-ff-frame ax-ff-ember-glow max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl p-5 text-white sm:p-6"
            >
              <div className="mb-5 flex items-start justify-between gap-4 border-b border-amber-500/20 pb-4">
                <div>
                  <Badge variant="warning" className="mb-2">
                    {isTeamVsTeam ? `TEAM VS TEAM (${teamSize}v${teamSize}) • 1-PAY` : mode.toUpperCase()} •{' '}
                    {entryFee > 0 ? `FULL SLOT ${entryFee} TOKENS` : 'FREE ENTRY'} •{' '}
                    {winningPrizeTokens} TOKENS PRIZE
                  </Badge>
                  <h2 className="ax-booyah-text font-display text-2xl font-black uppercase sm:text-3xl">
                    {tournamentTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close payment window"
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:border-amber-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {submitted ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="space-y-5 py-4 text-center"
                >
                  <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
                    <motion.span
                      animate={{ scale: [1, 1.45, 1], opacity: [0.6, 0, 0.6] }}
                      transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                      className="absolute inset-0 rounded-full border-2 border-amber-400"
                    />
                    <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-emerald-400 bg-emerald-500/20 shadow-[0_0_32px_rgba(16,185,129,0.5)]">
                      <CheckCircle2 className="h-10 w-10 text-emerald-300" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Badge variant="success">
                      SEAT #{lockedSeatResult ?? selectedSeat} LOCKED • FIXED IN MATCH ROOM
                    </Badge>
                    <h3 className="font-display text-2xl font-bold text-white sm:text-3xl">
                      Tokens Deducted &amp; Seat #{lockedSeatResult ?? selectedSeat} Confirmed!
                    </h3>
                    <p className="mx-auto max-w-md text-sm leading-relaxed text-slate-300">
                      Your Free Fire ID (<strong className="text-amber-300">{freefireIgn}</strong> • UID:{' '}
                      <strong className="text-cyan-300">{freefireUid}</strong>) is now live in the Match Room lobby on{' '}
                      <strong className="text-emerald-300">Seat #{lockedSeatResult ?? selectedSeat}</strong> (fixed).
                    </p>
                  </div>

                  <div className="grid gap-3 rounded-xl border border-amber-500/25 bg-slate-950/80 p-4 text-left text-xs sm:grid-cols-3">
                    <div className="flex items-center gap-2 text-slate-200">
                      <Clock className="h-4 w-4 shrink-0 text-amber-400" />
                      <span>Review SLA: Under 10 Minutes</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-200">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                      <span>Anti-Bot UID Screening Queued</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-200">
                      <Coins className="h-4 w-4 shrink-0 text-cyan-400" />
                      <span>Auto-Issues Match Ticket + Room ID</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <Button asChild>
                      <Link href="/dashboard/tickets" onClick={() => setOpen(false)}>
                        Open Match Tickets Vault
                      </Link>
                    </Button>
                    <Button variant="outline" asChild>
                      <Link href="/dashboard/registrations" onClick={() => setOpen(false)}>
                        View My Registrations
                      </Link>
                    </Button>
                  </div>
                </motion.div>
              ) : myLockedSeat ? (
                <div className="space-y-4 rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-5 text-center">
                  <Badge variant="success" className="gap-1">
                    <Lock className="h-3.5 w-3.5" /> SEAT #{myLockedSeat.seat_number ?? 1} FIXED FOR YOUR ACCOUNT
                  </Badge>
                  <h3 className="font-display text-2xl font-bold text-white">
                    {myLockedSeat.team_name} ({myLockedSeat.player_ign})
                  </h3>
                  <p className="font-mono text-sm text-cyan-300">Free Fire UID: {myLockedSeat.player_uid}</p>
                  <p className="text-xs text-slate-300">
                    Room seats are chosen once at entry time and stay fixed. Room ID &amp; Password unlock 20 mins before start.
                  </p>
                  <Button type="button" onClick={() => setOpen(false)}>
                    Close
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleConfirmSubmit} className="grid gap-5 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-300">
                        <Lock className="h-3.5 w-3.5" />
                        Step 1: Choose Match Room Seat (1-Time Fixed)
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
                    {entryFee > 0 && directQrAllowed && (
                      <UpiPaymentQrCard
                        amountInr={entryFee}
                        note={`SquadWar ${tournamentSlug}`}
                        customAdminQrUrl={paymentQrUrl}
                      />
                    )}

                    <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/10 p-3 text-xs text-cyan-100">
                      <p className="flex items-center gap-1.5 font-bold text-cyan-300">
                        <Gamepad2 className="h-4 w-4" />
                        <span>Step 2: Submit Real Free Fire IGN &amp; UID</span>
                      </p>
                      <p className="mt-1 text-slate-200">
                        Your IGN &amp; UID appear in the Match Room lobby on Seat #{selectedSeat} so players can verify each other.
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="quick-ff-ign">Free Fire Name (IGN) *</Label>
                        <Input
                          id="quick-ff-ign"
                          value={freefireIgn}
                          onChange={(e) => setFreefireIgn(e.target.value)}
                          required
                          placeholder="e.g. ARYAN_OP"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="quick-ff-uid">Free Fire UID / ID Code *</Label>
                        <Input
                          id="quick-ff-uid"
                          value={freefireUid}
                          onChange={(e) => setFreefireUid(e.target.value.replace(/\D/g, '').slice(0, 15))}
                          required
                          placeholder="e.g. 2145987612"
                          className="font-mono"
                        />
                      </div>
                    </div>

                    {(mode !== 'solo' || isTeamVsTeam) && (
                      <div className="space-y-1.5">
                        <Label htmlFor="quick-team-name">
                          <Users className="mr-1 inline h-3.5 w-3.5 text-amber-400" />
                          {isTeamVsTeam ? 'Your Team Name (1 Full Slot Booking) *' : 'Squad / Duo Name (optional)'}
                        </Label>
                        <Input
                          id="quick-team-name"
                          value={teamName}
                          onChange={(e) => setTeamName(e.target.value)}
                          required={isTeamVsTeam}
                          placeholder="e.g. Team Booyah Kings"
                        />
                      </div>
                    )}

                    {isTeamVsTeam && teammates.length > 0 && (
                      <div className="space-y-2.5 rounded-xl border border-amber-400/30 bg-slate-950/75 p-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-amber-300">
                            Full Roster ({teamSize} Players Covered in 1 Single Payment)
                          </span>
                          <span className="font-mono text-[11px] text-cyan-300">Captain + {teammates.length} Teammates</span>
                        </div>
                        <div className="space-y-2">
                          {teammates.map((player, idx) => (
                            <div key={idx} className="grid gap-2 sm:grid-cols-2">
                              <Input
                                aria-label={`Teammate ${idx + 2} IGN`}
                                value={player.ign}
                                onChange={(e) =>
                                  setTeammates((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, ign: e.target.value } : item))
                                  )
                                }
                                required
                                placeholder={`Player ${idx + 2} Free Fire IGN *`}
                              />
                              <Input
                                aria-label={`Teammate ${idx + 2} UID`}
                                value={player.uid}
                                onChange={(e) =>
                                  setTeammates((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, uid: e.target.value.replace(/\D/g, '').slice(0, 15) } : item
                                    )
                                  )
                                }
                                required
                                placeholder={`Player ${idx + 2} UID (6-15 digits) *`}
                                className="font-mono"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {entryFee > 0 && (
                      <div className="space-y-3">
                        <div className={`grid gap-2 text-xs ${directQrAllowed ? 'grid-cols-3' : 'grid-cols-2'}`}>
                          {directQrAllowed && (
                            <button
                              type="button"
                              onClick={() => setPayMethod('qr')}
                              className={`cursor-pointer rounded-lg border px-2 py-2 font-bold transition ${
                                payMethod === 'qr'
                                  ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                                  : 'border-slate-700 bg-slate-950/70 text-slate-300'
                              }`}
                            >
                              UPI QR (₹{entryFee})
                            </button>
                          )}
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

                        {payMethod === 'qr' && directQrAllowed ? (
                          <>
                            <div className="space-y-1.5">
                              <Label htmlFor="quick-utr">UPI Transaction ID / 12-Digit UTR *</Label>
                              <Input
                                id="quick-utr"
                                value={paymentRef}
                                onChange={(e) => setPaymentRef(e.target.value.toUpperCase())}
                                required
                                placeholder="e.g. 432198765432"
                                className="font-mono"
                              />
                            </div>
                            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-amber-400/45 bg-slate-950/75 px-3 py-2.5 text-xs font-medium text-amber-200 hover:border-amber-400">
                              <Upload className="h-4 w-4" />
                              <span>
                                {paymentProofPath
                                  ? 'Payment Screenshot Attached'
                                  : 'Upload Payment Screenshot (Optional)'}
                              </span>
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                onChange={handleProofUpload}
                              />
                            </label>
                          </>
                        ) : tokenBalanceOk ? (
                          <div className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 p-3 text-xs text-emerald-200">
                            Paying <strong>{entryFee} {payMethod} Tokens</strong> directly from your balance! Any tournament win awards withdrawable <strong>A Tokens</strong>.
                          </div>
                        ) : (
                          <div className="rounded-lg border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-100">
                            Need <strong>{entryFee} A or AR Tokens</strong> to join (Available: {aBalance} A, {arBalance} AR). Open your{' '}
                            <Link href="/dashboard/wallet" className="font-bold text-amber-300 underline" onClick={() => setOpen(false)}>
                              Wallet
                            </Link>{' '}
                            to view balances and referral rewards.
                          </div>
                        )}
                      </div>
                    )}

                    <div className="space-y-3 pt-2">
                      {entryFee > 0 && payMethod === 'qr' && directQrAllowed ? (
                        <SlideToConfirmButton
                          label={`Slide to Pay ₹${entryFee} & Lock Seat #${selectedSeat}`}
                          confirmedLabel="Verified! Locking Seat..."
                          disabled={!canSubmit}
                          disabledReason={
                            !ignValid || !uidValid
                              ? 'Enter Free Fire IGN & UID to unlock'
                              : 'Enter 8+ digit UTR number to unlock'
                          }
                          busy={busy}
                          onConfirm={executeEnrollRequest}
                        />
                      ) : (
                        <div className="space-y-2.5">
                          <SlideToConfirmButton
                            label={
                              entryFee > 0
                                ? `Slide to Pay ${entryFee} ${payMethod} Tokens & Lock Seat #${selectedSeat}`
                                : `Slide to Lock Free Seat #${selectedSeat}`
                            }
                            confirmedLabel={`Seat #${selectedSeat} Locked!`}
                            disabled={!canSubmit}
                            disabledReason={
                              !seatValid
                                ? 'Select an open seat first'
                                : !ignValid || !uidValid
                                  ? 'Enter Free Fire IGN & 6-15 digit UID to unlock'
                                  : !teamNameValid || !teammatesValid
                                    ? 'Complete Team Name & teammate IDs to unlock'
                                    : `Need ${entryFee} A or AR Tokens in Wallet`
                            }
                            busy={busy}
                            onConfirm={executeEnrollRequest}
                          />
                          <div className="flex justify-end">
                            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
