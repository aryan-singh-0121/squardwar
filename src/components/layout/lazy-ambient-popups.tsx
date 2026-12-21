'use client';

/**
 * File: src/components/layout/lazy-ambient-popups.tsx
 * Purpose: Shared UI / layout / SEO / security component under src/components/layout.
 * Exports: LazyAmbientPopups.
 * Imports: react, next/dynamic.
 * Client Component ('use client') | Hooks: useState, useEffect.
 * Scope: Reused across public, dashboard, auth, and admin App Router views.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';

const NotificationPopupManager = dynamic(
  () => import('./notification-popup').then((m) => m.NotificationPopupManager),
  { ssr: false }
);

const ReferralRewardPopup = dynamic(
  () => import('./referral-reward-popup').then((m) => m.ReferralRewardPopup),
  { ssr: false }
);

const GuestLoginPopup = dynamic(
  () => import('./guest-login-popup').then((m) => m.GuestLoginPopup),
  { ssr: false }
);

export function LazyAmbientPopups({ userId }: { userId?: string }) {
  const [hydratedIdle, setHydratedIdle] = useState(false);

  // Defer ambient popup bundle loading until after first paint / idle so initial LCP & TTI stay fast
  useEffect(() => {
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let idleId: number | null = null;

    const enable = () => {
      timerId = setTimeout(() => setHydratedIdle(true), 1200);
    };

    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(enable, { timeout: 1500 });
    } else {
      enable();
    }

    return () => {
      if (idleId !== null && typeof w.cancelIdleCallback === 'function') {
        w.cancelIdleCallback(idleId);
      }
      if (timerId !== null) clearTimeout(timerId);
    };
  }, []);

  if (!hydratedIdle) return null;

  return (
    <>
      {userId ? <NotificationPopupManager userId={userId} /> : <GuestLoginPopup />}
      {userId ? <ReferralRewardPopup isLoggedIn /> : null}
    </>
  );
}
