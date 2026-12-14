'use client';

import dynamic from 'next/dynamic';

const NotificationPopupManager = dynamic(
  () => import('./notification-popup').then((m) => m.NotificationPopupManager),
  { ssr: false }
);

const ReferralRewardPopup = dynamic(
  () => import('./referral-reward-popup').then((m) => m.ReferralRewardPopup),
  { ssr: false }
);

export function LazyAmbientPopups({ userId }: { userId?: string }) {
  return (
    <>
      {userId ? <NotificationPopupManager userId={userId} /> : null}
      <ReferralRewardPopup isLoggedIn={Boolean(userId)} />
    </>
  );
}
