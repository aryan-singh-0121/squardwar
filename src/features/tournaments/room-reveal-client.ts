'use client';

/**
 * File: src/features/tournaments/room-reveal-client.ts
 * Kya Kam Hai (Job): Domain service (tournaments/room-reveal-client) encapsulating Squad War rules, DB queries & cache.
 * Controls Features: local component/helper behavior.
 * Security & Parity: Keeps strict input validation and zero unauthorized data leaks.
 * Exports: useMatchRoomReveal.
 * Endpoints: /api/v1/matches/.
 * Runtime Scope: Browser Client Component | Squad War Platform.
 */

import { useState } from 'react';
import { toast } from 'sonner';

export function useMatchRoomReveal(defaultErrorMessage: string) {
  const [secrets, setSecrets] = useState<Record<string, { roomId: string; roomPassword: string }>>({});
  const [loadingId, setLoadingId] = useState<string | null>(null);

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
