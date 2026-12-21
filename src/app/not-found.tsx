/**
 * File: src/app/not-found.tsx
 * Purpose: Next.js special App Router route/metadata handler (not-found.tsx).
 * Exports: metadata, RootNotFoundPage.
 * Imports: next, next/link, lucide-react.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldAlert, Home, Trophy, BookOpen } from 'lucide-react';

export const metadata: Metadata = {
  title: '404 — Page Not Found | Squad War',
  description: 'The requested Squad War page could not be found.',
  robots: { index: false, follow: false, nocache: true },
};

export default function RootNotFoundPage() {
  return (
    <main className="mx-auto flex min-h-[75vh] max-w-2xl flex-col items-center justify-center px-4 py-16 text-center">
      <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-300">
        <ShieldAlert className="h-7 w-7" />
      </div>
      <p className="font-mono text-xs font-bold uppercase tracking-widest text-amber-300">HTTP 404</p>
      <h1 className="mt-2 font-display text-3xl font-black text-white sm:text-4xl">
        Page Not Found
      </h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300">
        The tournament page or link you opened does not exist or may have moved. Browse active Free Fire lobbies or return home below.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/en"
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-5 py-2.5 text-sm font-bold text-slate-950"
        >
          <Home className="h-4 w-4" />
          <span>Go Home</span>
        </Link>
        <Link
          href="/en/tournaments"
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
        >
          <Trophy className="h-4 w-4 text-amber-300" />
          <span>Free Fire Tournaments</span>
        </Link>
        <Link
          href="/en/how-to-join"
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
        >
          <BookOpen className="h-4 w-4 text-cyan-300" />
          <span>How to Join</span>
        </Link>
      </div>
    </main>
  );
}
