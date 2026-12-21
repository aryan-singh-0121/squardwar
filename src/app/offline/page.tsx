/**
 * File: src/app/offline/page.tsx
 * Purpose: Next.js Server Page component rendering route /offline.
 * Exports: metadata, OfflinePage.
 * Imports: next, next/link.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Rendered inside [locale] layout with Next.js App Router streaming.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Offline',
  robots: { index: false, follow: false, nocache: true },
};

export default function OfflinePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#060913] px-4 text-center text-slate-100">
      <img src="/logo/arenax-logo.svg" alt="Squad War" className="mb-6 h-10 w-auto" />
      <h1 className="font-display text-3xl font-bold text-white">You are Offline</h1>
      <p className="mt-2 max-w-md text-sm text-slate-400">
        Live tournament schedules, leaderboards, and private room credentials require an active internet connection.
      </p>
      <Link
        href="/en"
        className="mt-6 rounded-lg bg-gradient-to-r from-cyan-400 to-violet-500 px-5 py-2.5 text-sm font-bold text-slate-950"
      >
        Retry Connection
      </Link>
    </div>
  );
}
