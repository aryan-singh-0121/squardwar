'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

export function useMatchRoomReveal(defaultErrorMessage: string) {
  const [secrets, setSecrets] = useState<Record<string, { roomId: string; roomPassword: string }>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/v1/cron/match-reminders', { method: 'POST' }).catch(() => {});
  }, []);

  const revealRoom = async (matchId: string) => {
    setLoadingId(matchId);
    try {
      const res = await fetch(`/api/v1/matches/${matchId}/room`, {
        method: 'POST',
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || defaultErrorMessage);
        return;
      }
      setSecrets((prev) => ({
        ...prev,
        [matchId]: { roomId: data.roomId, roomPassword: data.roomPassword },
      }));
    } finally {
      setLoadingId(null);
    }
  };

  return { secrets, loadingId, revealRoom };
}
