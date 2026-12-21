/**
 * File: src/app/[locale]/winners/loading.tsx
 * Purpose: Next.js special App Router route/metadata handler (loading.tsx).
 * Exports: WinnersLoading.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export default function WinnersLoading() {
  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <div className="h-28 animate-pulse rounded-2xl border border-white/10 bg-[#0B101C]" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-28 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
        <div className="h-28 animate-pulse rounded-xl border border-white/10 bg-[#0D111A]" />
      </div>
      <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-[#0D111A]" />
    </div>
  );
}
