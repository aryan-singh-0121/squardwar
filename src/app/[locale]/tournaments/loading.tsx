/**
 * File: src/app/[locale]/tournaments/loading.tsx
 * Purpose: Next.js special App Router route/metadata handler (loading.tsx).
 * Exports: TournamentsLoadingSkeleton.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export default function TournamentsLoadingSkeleton() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-10 sm:px-6 lg:px-8 animate-pulse">
      <div className="h-36 rounded-2xl border border-white/10 bg-white/[0.03]" />
      <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <div className="h-80 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-80 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-80 rounded-2xl border border-white/10 bg-white/[0.03]" />
      </div>
    </div>
  );
}
