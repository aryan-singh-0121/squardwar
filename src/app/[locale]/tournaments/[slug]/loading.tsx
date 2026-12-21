/**
 * File: src/app/[locale]/tournaments/[slug]/loading.tsx
 * Purpose: Next.js special App Router route/metadata handler (loading.tsx).
 * Exports: TournamentDetailLoading.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export default function TournamentDetailLoading() {
  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="h-52 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-20 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
      </div>
      <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
    </div>
  );
}
