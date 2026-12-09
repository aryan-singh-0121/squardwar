'use client';

import { useRouter } from '@/i18n/navigation';
import { toast } from 'sonner';
import type { RoomSeatEntry } from '@/features/tournaments/service';
import { MatchRoomSeatGrid, type RoomSpecSummary } from '@/components/tournament/match-room-seat-grid';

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
}) {
  const router = useRouter();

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

  return (
    <MatchRoomSeatGrid
      maximumSlots={maximumSlots}
      roomSeats={roomSeats}
      isTeamVsTeam={isTeamVsTeam}
      currentUserId={currentUserId}
      roomInfo={roomInfo}
      onPickSeatTrigger={canRegister ? handleSeatClick : undefined}
    />
  );
}
