'use client';

/**
 * File: src/features/tournaments/room-reveal-client.ts
 * Purpose: Backend domain service module for tournaments business logic and data orchestration.
 * Exports: useMatchRoomReveal.
 * APIs: /api/v1/matches/.
 * Client Component ('use client') | Hooks: useState.
 * Scope: Invoked by Server Components and /api/v1/* Route Handlers with Supabase and cache integration.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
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
