'use client';

/**
 * File: src/components/tournament/interactive-room-seat-map.tsx
 * Kya Kam Hai (Job): Tournament UI component (interactive-room-seat-map) managing cards, filters, countdowns, or seat maps.
 * Controls Features: Room seat booking, Team A/B selection & seat switching.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: InteractiveRoomSeatMap.
 * Endpoints: /api/v1/tournaments/report, /api/v1/registrations/switch-seat.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useEffect, useState } from 'react';
import { ArrowLeftRight, CheckCircle2, Gamepad2, X } from 'lucide-react';
import { useRouter } from '@/i18n/navigation';
import { toast } from 'sonner';
import type { RoomSeatEntry } from '@/features/tournaments/service';
import { MatchRoomSeatGrid, type RoomSpecSummary } from '@/components/tournament/match-room-seat-grid';
import { Button } from '@/components/ui/button';

export function InteractiveRoomSeatMap({
  tournamentId,
  tournamentSlug,
  locale,
  canRegister,
  isSignedIn,
  maximumSlots,
  roomSeats,
  isTeamVsTeam,
  currentUserId,
  roomInfo,
  startAtIso,
}: {
  tournamentId: string;
  tournamentSlug: string;
  locale: string;
  canRegister: boolean;
  isSignedIn: boolean;
  maximumSlots: number;
  roomSeats: RoomSeatEntry[];
  isTeamVsTeam: boolean;
  currentUserId?: string;
  roomInfo: RoomSpecSummary;
  startAtIso?: string | null;
}) {
  const router = useRouter();
  const [pendingSwitchSeat, setPendingSwitchSeat] = useState<number | null>(null);
  const [switchingToSeat, setSwitchingToSeat] = useState<number | null>(null);
  const [reportedUserIds, setReportedUserIds] = useState<string[]>([]);

  const myJoinedSeat = currentUserId
    ? roomSeats.find((s) => s.captain_id === currentUserId) ?? null
    : null;

  useEffect(() => {
    if (!myJoinedSeat || !tournamentId) return;
    let active = true;
    const t = setTimeout(() => {
      void fetch(`/api/v1/tournaments/report?tournamentId=${encodeURIComponent(tournamentId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (active && d && Array.isArray(d.reportedUserIds)) {
            setReportedUserIds(d.reportedUserIds as string[]);
          }
        })
        .catch(() => {});
    }, 0);
    return () => {
      active = false;
      clearTimeout(t);
    };
  }, [myJoinedSeat, tournamentId]);

  const handleSeatClick = (seatNumber: number) => {
    if (!canRegister) {
      toast.info('Registration is closed or all seats are full.');
      return;
    }
    if (!isSignedIn) {
      router.push(`/login?next=${encodeURIComponent(`/${locale}/tournaments/${tournamentSlug}`)}`);
      return;
    }
    window.dispatchEvent(
      new CustomEvent('arenax:open-enroll-seat', {
        detail: { tournamentId, seatNumber },
      })
    );
  };

  const handleSwitchSeatRequest = (targetSeat: number) => {
    if (!canRegister) {
      toast.info('Seat switching closes once registration ends or match starts.');
      return;
    }
    if (!myJoinedSeat) {
      handleSeatClick(targetSeat);
      return;
    }
    setPendingSwitchSeat(targetSeat);
  };

  const confirmSeatSwitch = async () => {
    if (!pendingSwitchSeat) return;
    setSwitchingToSeat(pendingSwitchSeat);
    try {
      const res = await fetch('/api/v1/registrations/switch-seat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tournamentId, seatNumber: pendingSwitchSeat }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || 'Could not switch seat.');
        return;
      }
      toast.success(data.message || `Switched cleanly to Seat #${pendingSwitchSeat}!`);
      setPendingSwitchSeat(null);
      router.refresh();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('arenax:tournament-joined', { detail: { tournamentId } }));
      }
    } finally {
      setSwitchingToSeat(null);
    }
  };

  return (
    <div className="space-y-3">
      {canRegister && !myJoinedSeat && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-xs">
          <div className="text-amber-100">
            <strong className="text-white">Ready?</strong> Pick an open seat to join.
          </div>
          <Button
            type="button"
            size="sm"
            className="ax-ff-btn-gold gap-1.5 border-0"
            onClick={() => {
              if (!isSignedIn) {
                router.push(`/login?next=${encodeURIComponent(`/${locale}/tournaments/${tournamentSlug}`)}`);
                return;
              }
              window.dispatchEvent(
                new CustomEvent('arenax:open-enroll-seat', {
                  detail: { tournamentId },
                })
              );
            }}
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            <span>
              {(roomInfo.entryFee ?? 0) > 0 ? `Join Match (${roomInfo.entryFee} Tokens)` : 'Join Match Free'}
            </span>
          </Button>
        </div>
      )}

      {pendingSwitchSeat !== null && myJoinedSeat && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-400/50 bg-cyan-500/10 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 text-cyan-100">
            <ArrowLeftRight className="h-4 w-4 text-cyan-300" />
            <span>
              Move from <strong className="text-white">#{myJoinedSeat.seat_number ?? 1}</strong> to{' '}
              <strong className="text-emerald-300">#{pendingSwitchSeat}</strong>? (Free)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={switchingToSeat !== null}
              onClick={confirmSeatSwitch}
              className="gap-1.5"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{switchingToSeat ? 'Switching...' : `Confirm Seat #${pendingSwitchSeat}`}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={switchingToSeat !== null}
              onClick={() => setPendingSwitchSeat(null)}
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      <MatchRoomSeatGrid
        maximumSlots={maximumSlots}
        roomSeats={roomSeats}
        isTeamVsTeam={isTeamVsTeam}
        currentUserId={currentUserId}
        roomInfo={roomInfo}
        tournamentId={tournamentId}
        startAtIso={startAtIso}
        registrationOpen={canRegister}
        isJoined={Boolean(myJoinedSeat)}
        reportedUserIds={reportedUserIds}
        onReportSubmitted={(uid) => setReportedUserIds((prev) => [...prev, uid])}
        switchingToSeat={switchingToSeat}
        onPickSeatTrigger={canRegister && !myJoinedSeat ? handleSeatClick : undefined}
        onSwitchSeatTrigger={canRegister && myJoinedSeat ? handleSwitchSeatRequest : undefined}
      />
    </div>
  );
}
