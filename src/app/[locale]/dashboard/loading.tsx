/**
 * File: src/app/[locale]/dashboard/loading.tsx
 * Purpose: Next.js special App Router route/metadata handler (loading.tsx).
 * Exports: DashboardLoadingSkeleton.
 * Imports: standard Node/Next/React primitives.
 * Pure deterministic execution aligned with Squad War project build and lint checks.
 * Scope: Served directly by Next.js App Router for crawlers, PWA, auth callbacks, or error boundaries.
 * Note: Preserves existing runtime behavior cleanly without altering app logic.
 */

export default function DashboardLoadingSkeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="h-24 rounded-2xl border border-white/10 bg-white/[0.03]" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
        <div className="h-28 rounded-2xl border border-white/10 bg-white/[0.03]" />
      </div>
      <div className="h-64 rounded-2xl border border-white/10 bg-white/[0.03]" />
    </div>
  );
}
